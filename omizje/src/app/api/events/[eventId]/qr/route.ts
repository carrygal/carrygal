import QRCode from "qrcode";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { appUrl } from "@/lib/env";
import { isUuid } from "@/lib/tokens";
import { assertOwnedEvent } from "@/server/access";

/** QR code for the shared event link or for one personal invitation (organizer only). */
export async function GET(req: Request, ctx: RouteContext<"/api/events/[eventId]/qr">) {
  const { eventId } = await ctx.params;
  let event;
  try {
    ({ event } = await assertOwnedEvent(eventId));
  } catch {
    return new Response("Ni dostopa", { status: 403 });
  }
  const sp = new URL(req.url).searchParams;
  const invitationId = sp.get("invitation");
  let url = `${appUrl()}/d/${event.publicToken}`;
  let filename = "omizje-skupna-povezava";
  if (invitationId) {
    if (!isUuid(invitationId)) return new Response("Ni najdeno", { status: 404 });
    const [inv] = await db
      .select({ token: schema.invitations.token, name: schema.invitations.name })
      .from(schema.invitations)
      .where(and(eq(schema.invitations.id, invitationId), eq(schema.invitations.eventId, event.id)));
    if (!inv) return new Response("Ni najdeno", { status: 404 });
    url = `${appUrl()}/v/${inv.token}`;
    filename = `omizje-vabilo-${inv.name.normalize("NFD").replace(/[^\w]+/g, "-").toLowerCase()}`;
  }
  const opts = { margin: 1, color: { dark: "#1d1a16", light: "#ffffff" }, errorCorrectionLevel: "M" as const };
  if (sp.get("format") === "png") {
    const png = await QRCode.toBuffer(url, { ...opts, width: 1024 });
    return new Response(new Uint8Array(png), {
      headers: { "Content-Type": "image/png", "Content-Disposition": `attachment; filename="${filename}.png"`, "Cache-Control": "private, no-store" },
    });
  }
  const svg = await QRCode.toString(url, { ...opts, type: "svg" });
  return new Response(svg, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "private, no-store" } });
}
