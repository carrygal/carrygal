import type { Metadata } from "next";
import Link from "next/link";
import { CalendarDays, Plus } from "lucide-react";
import { requireUser } from "@/lib/auth/session";
import { getEventStats, listEventsForUser } from "@/server/queries";
import { todayIso } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState, PageHeader } from "@/components/ui/misc";
import { EventCard } from "@/components/events/event-card";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Moji dogodki" };

export default async function EventsPage(props: PageProps<"/dogodki">) {
  const user = await requireUser();
  const sp = await props.searchParams;
  const view = sp.pogled === "pretekli" ? "past" : sp.pogled === "odpovedani" ? "cancelled" : "upcoming";
  const all = await listEventsForUser(user.id);
  const today = todayIso();
  const lists = {
    upcoming: all.filter((e) => e.date >= today && !e.cancelledAt),
    past: all.filter((e) => e.date < today && !e.cancelledAt).reverse(),
    cancelled: all.filter((e) => e.cancelledAt),
  };
  const events = lists[view];
  const stats = await getEventStats(events.map((e) => e.id));
  const tabs = [
    { key: "upcoming", href: "/dogodki", label: "Prihajajoči", n: lists.upcoming.length },
    { key: "past", href: "/dogodki?pogled=pretekli", label: "Pretekli", n: lists.past.length },
    { key: "cancelled", href: "/dogodki?pogled=odpovedani", label: "Odpovedani", n: lists.cancelled.length },
  ];
  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 py-8 sm:px-8 sm:py-10">
      <PageHeader
        title="Moji dogodki"
        description="Vsi dogodki, ki jih organizirate."
        actions={
          <Button asChild>
            <Link href="/dogodki/nov">
              <Plus /> Nov dogodek
            </Link>
          </Button>
        }
      />
      <nav className="mt-6 flex gap-1 border-b border-line" aria-label="Pogled">
        {tabs
          .filter((t) => t.key !== "cancelled" || t.n > 0)
          .map((t) => (
            <Link
              key={t.key}
              href={t.href}
              aria-current={view === t.key ? "page" : undefined}
              className={cn(
                "-mb-px flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium transition-colors",
                view === t.key ? "border-ink text-ink" : "border-transparent text-ink-2 hover:text-ink",
              )}
            >
              {t.label}
              <span className="rounded-sm bg-sunken px-1.5 text-[11px] tabular text-ink-2">{t.n}</span>
            </Link>
          ))}
      </nav>
      {events.length === 0 ? (
        <Card className="mt-6">
          <EmptyState
            icon={<CalendarDays />}
            title={view === "upcoming" ? "Ni prihajajočih dogodkov" : view === "past" ? "Ni preteklih dogodkov" : "Ni odpovedanih dogodkov"}
            description={view === "upcoming" ? "Ustvarite nov dogodek in povabite goste." : undefined}
            action={
              view === "upcoming" ? (
                <Button asChild>
                  <Link href="/dogodki/nov"><Plus /> Nov dogodek</Link>
                </Button>
              ) : undefined
            }
          />
        </Card>
      ) : (
        <div className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {events.map((e) => (
            <EventCard key={e.id} event={e} stats={stats.get(e.id)!} />
          ))}
        </div>
      )}
    </div>
  );
}
