import { assertOwnedEvent } from "@/server/access";
import { getSeatingExport } from "@/server/seating-export";
import { renderSeatingPdf } from "@/server/pdf/seating-pdf";
import { csvResponse, slugify } from "@/server/csv";
import { dietaryLabel } from "@/lib/constants";
import { formatDateLong, formatTimeRange } from "@/lib/format";

/** Seating plan export for the organizer: ?format=pdf (plan + lists) or ?format=csv (guest → table). */
export async function GET(req: Request, ctx: RouteContext<"/api/events/[eventId]/export/seating">) {
  const { eventId } = await ctx.params;
  let event;
  try {
    ({ event } = await assertOwnedEvent(eventId));
  } catch {
    return new Response("Ni dostopa", { status: 403 });
  }
  const format = new URL(req.url).searchParams.get("format") === "csv" ? "csv" : "pdf";
  const data = await getSeatingExport(event.id);

  if (format === "csv") {
    const rows: (string | number)[][] = [["Miza", "Sedež", "Gost", "Vabilo", "Otrok", "Odgovor", "Prehrana", "Alergije", "Opomba sedeža"]];
    for (const t of data.tables)
      for (const s of t.seats) {
        if (!s.guest) continue;
        const g = s.guest;
        rows.push([t.name, s.number, g.name, g.invitationName, g.isChild ? "da" : "", g.status === "maybe" ? "Morda" : "Prihaja", g.dietary.map(dietaryLabel).join(", "), g.allergies ?? "", s.note ?? ""]);
      }
    for (const g of data.unseated) rows.push(["Brez sedeža", "", g.name, g.invitationName, g.isChild ? "da" : "", g.status === "maybe" ? "Morda" : "Prihaja", g.dietary.map(dietaryLabel).join(", "), g.allergies ?? "", ""]);
    return csvResponse(rows, `sedezni-red-${event.title}`);
  }

  const when = [formatDateLong(event.date), event.startTime ? formatTimeRange(event.startTime, event.endTime) : null].filter(Boolean).join(", ");
  const subtitle = [when, event.locationName].filter(Boolean).join(" · ");
  const pdf = await renderSeatingPdf({ title: event.title, subtitle, data });
  return new Response(new Uint8Array(pdf), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="sedezni-red-${slugify(event.title)}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
