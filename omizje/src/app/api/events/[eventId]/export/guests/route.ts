import { appUrl } from "@/lib/env";
import { assertOwnedEvent } from "@/server/access";
import { getGroups, getGuestList } from "@/server/queries";
import { STATUS_META, dietaryLabel } from "@/lib/constants";
import { formatDateTime } from "@/lib/format";
import { csvResponse } from "@/server/csv";

/** One row per person – suits catering lists, place cards and spreadsheets. */
export async function GET(_req: Request, ctx: RouteContext<"/api/events/[eventId]/export/guests">) {
  const { eventId } = await ctx.params;
  let event;
  try {
    ({ event } = await assertOwnedEvent(eventId));
  } catch {
    return new Response("Ni dostopa", { status: 403 });
  }
  const [guests, groups] = await Promise.all([getGuestList(event.id), getGroups(event.id)]);
  const groupName = new Map(groups.map((g) => [g.id, g.name]));
  const rows: (string | number)[][] = [
    ["Vabilo", "Oseba", "Otrok", "Odgovor", "Udeležba osebe", "Skupina", "VIP", "E-pošta", "Telefon", "Miza", "Sedež", "Prehrana", "Alergije", "Prinese", "Sporočilo gosta", "Zasebna opomba", "Odgovoril", "Povezava"],
  ];
  for (const g of guests) {
    for (const a of g.attendees) {
      rows.push([
        g.name,
        a.name,
        a.isChild ? "da" : "",
        STATUS_META[g.status].label,
        g.status === "no" || a.attending === false ? "ne" : a.attending ? "da" : "",
        g.groupId ? groupName.get(g.groupId) ?? "" : "",
        g.isVip ? "da" : "",
        a.isPrimary ? g.email ?? "" : "",
        a.isPrimary ? g.phone ?? "" : "",
        a.seat ? a.seat.tableName : "",
        a.seat ? a.seat.seatNumber : "",
        a.dietary.map(dietaryLabel).join(", "),
        a.allergies ?? "",
        a.isPrimary ? g.claims.join(", ") : "",
        a.isPrimary ? g.guestMessage ?? "" : "",
        a.isPrimary ? g.privateNote ?? "" : "",
        a.isPrimary && g.respondedAt ? formatDateTime(g.respondedAt) : "",
        a.isPrimary ? `${appUrl()}/v/${g.token}` : "",
      ]);
    }
  }
  return csvResponse(rows, `gostje-${event.title}`);
}
