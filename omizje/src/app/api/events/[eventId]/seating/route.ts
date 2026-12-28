import { NextResponse } from "next/server";
import { publish } from "@/lib/realtime";
import { assertOwnedEvent } from "@/server/access";
import { sameOrigin } from "@/server/http";
import { ensurePlan, getSeatableGuests, loadPlanDoc } from "@/server/seating";
import { savePlan } from "@/server/seating-save";

const MAX_BODY = 2_000_000;

async function owned(eventId: string) {
  try {
    return (await assertOwnedEvent(eventId)).event;
  } catch {
    return null;
  }
}

/** Current plan snapshot (used by the editor to recover from a revision conflict). */
export async function GET(_req: Request, ctx: RouteContext<"/api/events/[eventId]/seating">) {
  const { eventId } = await ctx.params;
  const event = await owned(eventId);
  if (!event) return NextResponse.json({ error: "Ni dostopa." }, { status: 403 });
  const plan = await ensurePlan(event.id);
  const [{ doc, revision }, guests] = await Promise.all([loadPlanDoc(plan.id), getSeatableGuests(event.id)]);
  return NextResponse.json({ doc, revision, guests }, { headers: { "Cache-Control": "no-store" } });
}

export async function PUT(req: Request, ctx: RouteContext<"/api/events/[eventId]/seating">) {
  if (!sameOrigin(req)) return NextResponse.json({ error: "Neveljaven izvor zahteve." }, { status: 403 });
  const { eventId } = await ctx.params;
  const event = await owned(eventId);
  if (!event) return NextResponse.json({ error: "Ni dostopa." }, { status: 403 });
  const text = await req.text();
  if (text.length > MAX_BODY) return NextResponse.json({ error: "Načrt je prevelik." }, { status: 413 });
  let body: { revision?: unknown; doc?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return NextResponse.json({ error: "Neveljavna zahteva." }, { status: 400 });
  }
  if (typeof body.revision !== "number") return NextResponse.json({ error: "Manjka različica." }, { status: 400 });
  await ensurePlan(event.id);
  try {
    const result = await savePlan(event.id, body.revision, body.doc);
    if (!result.ok) {
      if (result.status === 409) return NextResponse.json({ conflict: true, revision: result.revision }, { status: 409 });
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    await publish(event.id, "seating");
    return NextResponse.json(result);
  } catch (err) {
    console.error("[seating save]", err);
    return NextResponse.json({ error: "Shranjevanje ni uspelo." }, { status: 500 });
  }
}
