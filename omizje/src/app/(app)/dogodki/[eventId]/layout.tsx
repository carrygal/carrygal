import Link from "next/link";
import { count, eq } from "drizzle-orm";
import { CalendarDays, Eye, MapPin } from "lucide-react";
import { db, schema } from "@/lib/db";
import { appUrl } from "@/lib/env";
import { getOwnedEventOr404 } from "@/server/access";
import { getContributionSummaries } from "@/server/queries";
import { eventTypeLabel } from "@/lib/constants";
import { daysUntil, formatCountdown, formatDateLong, formatTimeRange } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EventTabs } from "@/components/events/event-tabs";
import { ShareDialog } from "@/components/events/share-dialog";
import { LiveRefresh } from "@/components/realtime";

export default async function EventLayout(props: LayoutProps<"/dogodki/[eventId]">) {
  const { eventId } = await props.params;
  const { event } = await getOwnedEventOr404(eventId);
  const [[{ n: guests }], contrib] = await Promise.all([
    db.select({ n: count() }).from(schema.invitations).where(eq(schema.invitations.eventId, event.id)),
    getContributionSummaries([event.id]),
  ]);
  const days = daysUntil(event.date);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <LiveRefresh url={`/api/events/${event.id}/stream`} />
      <header className="no-print border-b border-line bg-surface">
        <div className="mx-auto w-full max-w-[1200px] px-4 pt-5 sm:px-8">
          <div className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[12.5px] text-ink-3">
                <Link href="/dogodki" className="hover:text-ink">Moji dogodki</Link>
                <span>/</span>
                <span className="truncate">{eventTypeLabel(event.type, event.customTypeLabel)}</span>
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                <h1 className="font-display text-[26px] font-medium leading-tight text-ink">{event.title}</h1>
                {event.cancelledAt ? (
                  <Badge tone="no">Odpovedan</Badge>
                ) : days < 0 ? (
                  <Badge tone="neutral">Mimo</Badge>
                ) : (
                  <Badge tone="pine">{formatCountdown(event.date)}</Badge>
                )}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] text-ink-2">
                <span className="flex items-center gap-1.5">
                  <CalendarDays className="size-3.5 text-ink-3" />
                  {formatDateLong(event.date)}
                  {event.startTime ? `, ${formatTimeRange(event.startTime, event.endTime)}` : ""}
                </span>
                {event.locationName && (
                  <span className="flex items-center gap-1.5">
                    <MapPin className="size-3.5 text-ink-3" />
                    {event.locationName}
                  </span>
                )}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <Button asChild variant="secondary" size="sm">
                <Link href={`/predogled/${event.id}`} target="_blank">
                  <Eye /> Pogled gosta
                </Link>
              </Button>
              <ShareDialog
                eventId={event.id}
                eventTitle={event.title}
                openUrl={`${appUrl()}/d/${event.publicToken}`}
                openRegistration={event.openRegistration}
              />
            </div>
          </div>
          <div className="mt-3">
            <EventTabs eventId={event.id} counts={{ guests, openItems: contrib.get(event.id)!.openItems }} />
          </div>
        </div>
      </header>
      <div className="flex min-h-0 flex-1 flex-col">{props.children}</div>
    </div>
  );
}
