import "server-only";
import { sql } from "@/lib/db";

/**
 * Real-time fan-out built on PostgreSQL LISTEN/NOTIFY: any server process that changes
 * event data publishes a small message, every process forwards it to its connected
 * Server-Sent-Events clients. Works across multiple app instances without extra services.
 */

export type RealtimeTopic = "rsvp" | "guests" | "contributions" | "announcements" | "seating" | "event" | "gallery" | "budget";
export type RealtimeMessage = { eventId: string; topic: RealtimeTopic; at: number };

const CHANNEL = "omizje_events";
type Listener = (msg: RealtimeMessage) => void;

const g = globalThis as unknown as {
  __omizjeRealtime?: { listeners: Map<string, Set<Listener>>; ready: Promise<void> | null };
};
const state = (g.__omizjeRealtime ??= { listeners: new Map(), ready: null });

function ensureListening() {
  if (!state.ready) {
    state.ready = sql
      .listen(CHANNEL, (payload) => {
        try {
          const msg = JSON.parse(payload) as RealtimeMessage;
          state.listeners.get(msg.eventId)?.forEach((fn: Listener) => fn(msg));
        } catch {
          /* ignore malformed payloads */
        }
      })
      .then(() => undefined)
      .catch((err) => {
        state.ready = null;
        console.error("Realtime LISTEN ni uspel:", err);
      });
  }
  return state.ready;
}

export async function publish(eventId: string, topic: RealtimeTopic) {
  try {
    await sql.notify(CHANNEL, JSON.stringify({ eventId, topic, at: Date.now() } satisfies RealtimeMessage));
  } catch (err) {
    console.error("Realtime NOTIFY ni uspel:", err);
  }
}

export async function subscribe(eventId: string, fn: Listener) {
  await ensureListening();
  let set = state.listeners.get(eventId);
  if (!set) state.listeners.set(eventId, (set = new Set<Listener>()));
  set.add(fn);
  return () => {
    set!.delete(fn);
    if (set!.size === 0) state.listeners.delete(eventId);
  };
}

export function sseResponse(eventId: string, signal: AbortSignal, filter?: (m: RealtimeMessage) => boolean) {
  const encoder = new TextEncoder();
  let cleanup: (() => void) | null = null;
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (data: string) => {
        try {
          controller.enqueue(encoder.encode(data));
        } catch {
          /* stream closed */
        }
      };
      send(`retry: 5000\n: connected\n\n`);
      const unsubscribe = await subscribe(eventId, (msg) => {
        if (!filter || filter(msg)) send(`event: change\ndata: ${JSON.stringify({ topic: msg.topic, at: msg.at })}\n\n`);
      });
      const heartbeat = setInterval(() => send(`: ping\n\n`), 25_000);
      cleanup = () => {
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          /* already closed */
        }
      };
      signal.addEventListener("abort", () => cleanup?.());
    },
    cancel() {
      cleanup?.();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
