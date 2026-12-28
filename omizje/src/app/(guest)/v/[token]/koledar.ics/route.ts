import { appUrl } from "@/lib/env";
import { buildIcs } from "@/lib/calendar";
import { getInvitationByToken } from "@/server/access";

export async function GET(_req: Request, ctx: RouteContext<"/v/[token]/koledar.ics">) {
  const { token } = await ctx.params;
  const found = await getInvitationByToken(token);
  if (!found) return new Response("Ni najdeno", { status: 404 });
  const { event } = found;
  const ics = buildIcs({
    uid: `${event.id}@omizje`,
    title: event.title,
    date: event.date,
    startTime: event.startTime,
    endTime: event.endTime,
    location: [event.locationName, event.address].filter(Boolean).join(", ") || null,
    description: event.description,
    url: `${appUrl()}/v/${token}`,
  });
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="dogodek.ics"`,
      "Cache-Control": "private, no-store",
    },
  });
}
