import Link from "next/link";
import { MapPin, Users } from "lucide-react";
import type { Event } from "@/lib/db/schema";
import type { EventStats } from "@/server/queries";
import { eventTypeLabel } from "@/lib/constants";
import { dateParts, formatCountdown, formatTimeRange, daysUntil, countLabel, PEOPLE } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { EventCover } from "./event-cover";
import { RsvpBar } from "./rsvp-bar";

export function EventCard({ event, stats }: { event: Event; stats: EventStats }) {
  const d = dateParts(event.date);
  const days = daysUntil(event.date);
  const past = days < 0;
  return (
    <Link
      href={`/dogodki/${event.id}`}
      className="group flex flex-col overflow-hidden rounded-lg border border-line bg-surface shadow-xs transition-[box-shadow,border-color] duration-200 hover:border-line-strong hover:shadow-md"
    >
      <div className="relative">
        <EventCover type={event.type} mediaId={event.coverMediaId} className="aspect-[16/7]" variant="sm" />
        <div className="absolute left-3 top-3 flex w-12 flex-col items-center rounded-md bg-surface/95 py-1.5 shadow-sm backdrop-blur-sm">
          <span className="text-[10px] font-semibold uppercase tracking-wider text-clay-600">{d.month}</span>
          <span className="font-display text-xl leading-none tabular">{d.day}</span>
        </div>
        {event.cancelledAt ? (
          <Badge tone="no" className="absolute right-3 top-3">Odpovedan</Badge>
        ) : past ? (
          <Badge tone="dark" className="absolute right-3 top-3 bg-ink/70">Mimo</Badge>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col p-4">
        <div className="text-xs font-medium text-ink-3">
          {eventTypeLabel(event.type, event.customTypeLabel)} · {formatCountdown(event.date)}
        </div>
        <h3 className="mt-1 line-clamp-2 font-display text-lg font-medium leading-snug text-ink">{event.title}</h3>
        <div className="mt-2 flex flex-col gap-1 text-[13px] text-ink-2">
          {(event.startTime || event.locationName) && (
            <span className="flex items-center gap-1.5 truncate">
              <MapPin className="size-3.5 shrink-0 text-ink-3" />
              <span className="truncate">
                {[formatTimeRange(event.startTime, event.endTime), event.locationName].filter(Boolean).join(" · ")}
              </span>
            </span>
          )}
        </div>
        <div className="mt-auto pt-4">
          <RsvpBar stats={stats} />
          <div className="mt-2 flex items-center justify-between text-xs text-ink-2">
            <span className="flex items-center gap-1.5">
              <Users className="size-3.5 text-ink-3" />
              {stats.invitations === 0 ? "Še ni povabljenih" : `Prihaja ${countLabel(stats.attendeesYes, PEOPLE)}`}
            </span>
            {stats.pending > 0 && <span className="text-ink-3">{stats.pending} brez odgovora</span>}
          </div>
        </div>
      </div>
    </Link>
  );
}
