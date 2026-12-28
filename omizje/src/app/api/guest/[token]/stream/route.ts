import { getInvitationByToken } from "@/server/access";
import { sseResponse } from "@/lib/realtime";

export const dynamic = "force-dynamic";

/** Guests only learn *that* something changed; the page re-fetches what they may see. */
export async function GET(req: Request, ctx: RouteContext<"/api/guest/[token]/stream">) {
  const { token } = await ctx.params;
  const found = await getInvitationByToken(token);
  if (!found) return new Response("Ni najdeno", { status: 404 });
  return sseResponse(found.event.id, req.signal, (m) => m.topic !== "budget");
}
