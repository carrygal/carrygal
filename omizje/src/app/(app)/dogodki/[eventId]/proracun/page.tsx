import type { Metadata } from "next";
import { asc, desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getOwnedEventOr404 } from "@/server/access";
import { getEventStats } from "@/server/queries";
import { BudgetManager } from "@/components/budget/budget-manager";

export const metadata: Metadata = { title: "Proračun" };

export default async function BudgetPage(props: PageProps<"/dogodki/[eventId]/proracun">) {
  const { eventId } = await props.params;
  const { event } = await getOwnedEventOr404(eventId);
  const [expenses, stats] = await Promise.all([
    db.select().from(schema.expenses).where(eq(schema.expenses.eventId, event.id)).orderBy(desc(schema.expenses.spentOn), asc(schema.expenses.createdAt)),
    getEventStats([event.id]).then((m) => m.get(event.id)!),
  ]);
  return (
    <div className="mx-auto flex w-full max-w-[1100px] flex-col gap-6 px-4 py-6 sm:px-8">
      <p className="text-[13px] text-ink-2">Proračun je zaseben in ga vidite samo vi.</p>
      <BudgetManager eventId={event.id} budgetCents={event.budgetCents} currency={event.currency} expenses={expenses} perPerson={stats.attendeesYes} />
    </div>
  );
}
