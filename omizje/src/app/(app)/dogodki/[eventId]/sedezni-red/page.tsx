import type { Metadata } from "next";
import { and, count, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getOwnedEventOr404 } from "@/server/access";
import { ensurePlan, getSeatableGuests, loadPlanDoc } from "@/server/seating";
import { SeatingEditor } from "@/components/seating/editor/seating-editor";

export const metadata: Metadata = { title: "Sedežni red" };

export default async function SeatingPage(props: PageProps<"/dogodki/[eventId]/sedezni-red">) {
  const { eventId } = await props.params;
  const { event } = await getOwnedEventOr404(eventId);
  const plan = await ensurePlan(event.id);
  const [{ doc, revision }, guests, [{ n: pending }]] = await Promise.all([
    loadPlanDoc(plan.id),
    getSeatableGuests(event.id),
    db
      .select({ n: count() })
      .from(schema.invitations)
      .where(and(eq(schema.invitations.eventId, event.id), eq(schema.invitations.status, "pending"))),
  ]);

  // Assignments of people who no longer attend are released here, and the organizer is told who.
  const seatable = new Set(guests.map((g) => g.id));
  const staleIds = [...new Set(Object.values(doc.assignments).filter((a) => !seatable.has(a)))];
  let staleNames: string[] = [];
  if (staleIds.length) {
    const rows = await db.select({ name: schema.attendees.name }).from(schema.attendees).where(inArray(schema.attendees.id, staleIds));
    staleNames = rows.map((r) => r.name);
    doc.assignments = Object.fromEntries(Object.entries(doc.assignments).filter(([, a]) => seatable.has(a)));
  }

  return (
    <SeatingEditor
      eventId={event.id}
      initialDoc={doc}
      initialRevision={revision}
      guests={guests}
      pendingInvitations={pending}
      visibility={event.seatingVisibility}
      staleNames={staleNames}
    />
  );
}
