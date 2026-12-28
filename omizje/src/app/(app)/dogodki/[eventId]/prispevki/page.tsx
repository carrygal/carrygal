import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getOwnedEventOr404 } from "@/server/access";
import { getContributions } from "@/server/queries";
import { SUGGESTED_ITEMS } from "@/lib/suggestions";
import { ContributionsManager } from "@/components/contributions/contributions-manager";

export const metadata: Metadata = { title: "Kdo kaj prinese" };

export default async function ContributionsPage(props: PageProps<"/dogodki/[eventId]/prispevki">) {
  const { eventId } = await props.params;
  const { event } = await getOwnedEventOr404(eventId);
  const [items, guests] = await Promise.all([
    getContributions(event.id),
    db
      .select({ id: schema.invitations.id, name: schema.invitations.name, status: schema.invitations.status })
      .from(schema.invitations)
      .where(eq(schema.invitations.eventId, event.id))
      .orderBy(asc(schema.invitations.name)),
  ]);
  return (
    <div className="mx-auto flex w-full max-w-[960px] flex-col gap-6 px-4 py-6 sm:px-8">
      <ContributionsManager
        eventId={event.id}
        items={items}
        guests={guests}
        suggestions={SUGGESTED_ITEMS[event.type] ?? SUGGESTED_ITEMS.custom}
        showContributions={event.showContributions}
        showClaimerNames={event.showClaimerNames}
      />
    </div>
  );
}
