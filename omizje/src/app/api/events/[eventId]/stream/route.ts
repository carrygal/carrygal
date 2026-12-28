import { assertOwnedEvent } from "@/server/access";
import { sseResponse } from "@/lib/realtime";

export const dynamic = "force-dynamic";

export async function GET(req: Request, ctx: RouteContext<"/api/events/[eventId]/stream">) {
  const { eventId } = await ctx.params;
  try {
    const { event } = await assertOwnedEvent(eventId);
    return sseResponse(event.id, req.signal);
  } catch {
    return new Response("Ni dostopa", { status: 403 });
  }
}
