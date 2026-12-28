import { and, asc, eq, gte } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { todayIso } from "@/lib/format";
import { AppSidebar, MobileTopBar } from "@/components/shell/sidebar";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const upcoming = await db
    .select({ id: schema.events.id, title: schema.events.title, date: schema.events.date, cancelledAt: schema.events.cancelledAt })
    .from(schema.events)
    .where(and(eq(schema.events.ownerId, user.id), gte(schema.events.date, todayIso())))
    .orderBy(asc(schema.events.date))
    .limit(8);
  const events = upcoming.map((e) => ({ id: e.id, title: e.title, date: e.date, cancelled: !!e.cancelledAt }));
  const u = { name: user.name, email: user.email };
  return (
    <div className="flex min-h-dvh">
      <AppSidebar user={u} events={events} />
      <div className="flex min-w-0 flex-1 flex-col">
        <MobileTopBar user={u} events={events} />
        <main className="flex min-w-0 flex-1 flex-col">{children}</main>
      </div>
    </div>
  );
}
