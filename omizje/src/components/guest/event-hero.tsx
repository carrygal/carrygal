import { CalendarDays, CalendarPlus, Clock, Mail, MapPin, Navigation, Phone, User } from "lucide-react";
import type { PublicEvent } from "@/server/guest";
import { eventTypeLabel } from "@/lib/constants";
import { formatDate, formatDateLong, formatTimeRange } from "@/lib/format";
import { googleCalendarUrl, mapsUrl } from "@/lib/calendar";
import { Button } from "@/components/ui/button";
import { EventCover } from "@/components/events/event-cover";

export function EventHero({
  event,
  greetingName,
  icsUrl,
  shareUrl,
}: {
  event: PublicEvent;
  greetingName?: string | null;
  icsUrl?: string | null;
  shareUrl: string;
}) {
  const map = mapsUrl(event.locationName, event.address);
  const cal = {
    uid: `${event.id}@omizje`,
    title: event.title,
    date: event.date,
    startTime: event.startTime,
    endTime: event.endTime,
    location: [event.locationName, event.address].filter(Boolean).join(", ") || null,
    description: event.description,
    url: shareUrl,
  };
  return (
    <div>
      <EventCover type={event.type} mediaId={event.coverMediaId} className="aspect-[16/9] sm:aspect-[2.2/1]" iconSize="lg" />
      <div className="px-5 pb-7 pt-6 sm:px-9 sm:pt-8">
        {event.cancelledAt && (
          <div className="mb-5 rounded-lg border border-no/25 bg-no-soft px-4 py-3 text-sm font-medium text-no">
            Organizator je dogodek odpovedal.
          </div>
        )}
        <div className="text-xs font-semibold uppercase tracking-[0.12em] text-clay-600">{eventTypeLabel(event.type, event.customTypeLabel)}</div>
        <h1 className="mt-2 font-display text-[32px] font-medium leading-[1.12] text-ink sm:text-[40px]">{event.title}</h1>
        {greetingName && (
          <p className="mt-3 text-[15px] text-ink-2">
            Vabilo za <span className="font-medium text-ink">{greetingName}</span>
          </p>
        )}

        <dl className="mt-6 grid gap-4 text-[15px] sm:grid-cols-2">
          <div className="flex gap-3">
            <CalendarDays className="mt-0.5 size-[18px] shrink-0 text-ink-3" />
            <div>
              <dt className="sr-only">Datum</dt>
              <dd className="font-medium first-letter:uppercase">{formatDateLong(event.date)}</dd>
              {event.startTime && (
                <dd className="mt-0.5 flex items-center gap-1.5 text-ink-2">
                  <Clock className="size-3.5" /> {formatTimeRange(event.startTime, event.endTime)}
                </dd>
              )}
            </div>
          </div>
          {(event.locationName || event.address) && (
            <div className="flex gap-3">
              <MapPin className="mt-0.5 size-[18px] shrink-0 text-ink-3" />
              <div>
                <dt className="sr-only">Lokacija</dt>
                {event.locationName && <dd className="font-medium">{event.locationName}</dd>}
                {event.address && <dd className="mt-0.5 text-ink-2">{event.address}</dd>}
                {map && (
                  <dd className="mt-1">
                    <a href={map} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-[13px] font-medium text-pine-700 hover:underline">
                      <Navigation className="size-3.5" /> Odpri zemljevid
                    </a>
                  </dd>
                )}
              </div>
            </div>
          )}
          <div className="flex gap-3 sm:col-span-2">
            <User className="mt-0.5 size-[18px] shrink-0 text-ink-3" />
            <div>
              <dt className="sr-only">Organizator</dt>
              <dd>
                Organizira <span className="font-medium">{event.organizerName}</span>
              </dd>
              {(event.organizerPhone || event.organizerEmail) && (
                <dd className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[13px]">
                  {event.organizerPhone && (
                    <a href={`tel:${event.organizerPhone.replace(/\s/g, "")}`} className="inline-flex items-center gap-1.5 text-ink-2 hover:text-ink">
                      <Phone className="size-3.5" /> {event.organizerPhone}
                    </a>
                  )}
                  {event.organizerEmail && (
                    <a href={`mailto:${event.organizerEmail}`} className="inline-flex items-center gap-1.5 text-ink-2 hover:text-ink">
                      <Mail className="size-3.5" /> {event.organizerEmail}
                    </a>
                  )}
                </dd>
              )}
            </div>
          </div>
        </dl>

        {event.description && <p className="mt-6 whitespace-pre-line text-[15px] leading-relaxed text-ink-2">{event.description}</p>}

        {!event.cancelledAt && (
          <div className="mt-6 flex flex-wrap gap-2">
            {icsUrl && (
              <Button asChild variant="secondary" size="sm">
                <a href={icsUrl} download>
                  <CalendarPlus /> Dodaj v koledar
                </a>
              </Button>
            )}
            <Button asChild variant="ghost" size="sm">
              <a href={googleCalendarUrl(cal)} target="_blank" rel="noreferrer noopener">
                Google Koledar
              </a>
            </Button>
          </div>
        )}
        {event.rsvpDeadline && !event.cancelledAt && (
          <p className="mt-5 text-[13px] text-ink-3">Prosimo, odgovorite do {formatDate(event.rsvpDeadline)}.</p>
        )}
      </div>
    </div>
  );
}
