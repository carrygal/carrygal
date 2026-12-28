import type { Metadata } from "next";
import Link from "next/link";
import { and, count, desc, eq, isNotNull, sql as dsql } from "drizzle-orm";
import {
  ArrowRight,
  Armchair,
  CalendarDays,
  Check,
  Clock,
  HandPlatter,
  Hourglass,
  Mail,
  MapPin,
  Megaphone,
  Phone,
  Send,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { db, schema } from "@/lib/db";
import { getOwnedEventOr404 } from "@/server/access";
import { getAnnouncements, getContributionSummaries, getContributions, getEventStats, getSeatingSummaries } from "@/server/queries";
import { mapsUrl } from "@/lib/calendar";
import { announcementKindLabel, categoryLabel } from "@/lib/constants";
import { countLabel, daysUntil, formatCountdown, formatDateLong, formatMoney, formatRelative, formatTimeRange, INVITATIONS, PEOPLE } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Progress, StatusBadge } from "@/components/ui/misc";
import { EventCover } from "@/components/events/event-cover";
import { RsvpBar } from "@/components/events/rsvp-bar";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Pregled dogodka" };

export default async function EventOverviewPage(props: PageProps<"/dogodki/[eventId]">) {
  const { eventId } = await props.params;
  const sp = await props.searchParams;
  const { event } = await getOwnedEventOr404(eventId);
  const [stats, contribSum, seatSum, items, announcements, recent, [{ spent }]] = await Promise.all([
    getEventStats([event.id]).then((m) => m.get(event.id)!),
    getContributionSummaries([event.id]).then((m) => m.get(event.id)!),
    getSeatingSummaries([event.id]).then((m) => m.get(event.id)!),
    getContributions(event.id),
    getAnnouncements(event.id),
    db
      .select({
        id: schema.invitations.id,
        name: schema.invitations.name,
        status: schema.invitations.status,
        respondedAt: schema.invitations.respondedAt,
        guestMessage: schema.invitations.guestMessage,
        people: dsql<number>`(select count(*) from ${schema.attendees} a where a.invitation_id = ${schema.invitations}.id and a.attending is distinct from false)`.mapWith(Number),
      })
      .from(schema.invitations)
      .where(and(eq(schema.invitations.eventId, event.id), isNotNull(schema.invitations.respondedAt)))
      .orderBy(desc(schema.invitations.respondedAt))
      .limit(6),
    db
      .select({ spent: dsql<number>`coalesce(sum(${schema.expenses.amountCents}), 0)`.mapWith(Number) })
      .from(schema.expenses)
      .where(eq(schema.expenses.eventId, event.id)),
  ]);
  const [{ n: photoCount }] = await db.select({ n: count() }).from(schema.eventPhotos).where(eq(schema.eventPhotos.eventId, event.id));

  const base = `/dogodki/${event.id}`;
  const isNew = sp.novo === "1";
  const isCopy = sp.kopija === "1";
  const days = daysUntil(event.date);

  const steps = [
    { done: stats.invitations > 0, title: "Dodajte goste", text: "Posamično ali z uvozom seznama.", href: `${base}/gostje`, icon: UserPlus },
    {
      done: stats.invitations > 0 && stats.pending < stats.invitations,
      title: "Pošljite vabila",
      text: "Osebne povezave, WhatsApp ali skupna povezava.",
      href: `${base}/gostje`,
      icon: Send,
    },
    { done: contribSum.items > 0, title: "Pripravite seznam »Kdo kaj prinese«", text: "Gostje sami izberejo, kaj prinesejo.", href: `${base}/prispevki`, icon: HandPlatter },
    { done: seatSum.tables > 0, title: "Narišite sedežni red", text: "Mize, prostor in razporeditev gostov.", href: `${base}/sedezni-red`, icon: Armchair },
  ];
  const stepsDone = steps.filter((s) => s.done).length;
  const showSteps = !event.cancelledAt && days >= 0 && (isNew || isCopy || stepsDone < steps.length);

  const openItems = items
    .map((i) => ({ ...i, claimed: Math.min(i.claims.length, i.slots) }))
    .filter((i) => i.claimed < i.slots)
    .slice(0, 5);
  const confirmedPeople = stats.attendeesYes;
  const capacityPct = event.capacity ? Math.round((confirmedPeople / event.capacity) * 100) : null;

  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 py-6 sm:px-8">
      {(isNew || isCopy) && (
        <div className="flex items-start gap-3 rounded-lg border border-pine-200 bg-pine-50 px-4 py-3 text-sm text-pine-800 animate-in fade-in">
          <Check className="mt-0.5 size-4 shrink-0" />
          <div>
            <span className="font-semibold">{isNew ? "Dogodek je ustvarjen." : "Kopija dogodka je ustvarjena."}</span>{" "}
            {isNew
              ? "Zdaj dodajte goste in jim pošljite vabila. Vse podrobnosti lahko kadar koli spremenite v nastavitvah."
              : "Gostje so dobili nove povezave in še nimajo odgovorov. Preverite datum in podrobnosti v nastavitvah."}
          </div>
        </div>
      )}

      {event.cancelledAt && (
        <div className="rounded-lg border border-no/30 bg-no-soft px-4 py-3 text-sm text-no">
          Dogodek je odpovedan. Gostje na vabilu vidijo obvestilo o odpovedi in ne morejo več odgovarjati.{" "}
          <Link href={`${base}/nastavitve`} className="font-medium underline">
            Nastavitve
          </Link>
        </div>
      )}

      {/* Stats */}
      <Card>
        <div className="grid grid-cols-2 divide-line sm:grid-cols-4 sm:divide-x max-sm:[&>*:nth-child(n+3)]:border-t max-sm:[&>*:nth-child(even)]:border-l">
          {[
            { label: "Prihaja", value: confirmedPeople, sub: stats.childrenYes ? `od tega otrok: ${stats.childrenYes}` : countLabel(stats.yes, INVITATIONS), href: `${base}/gostje?status=yes` },
            { label: "Morda", value: stats.attendeesMaybe, sub: countLabel(stats.maybe, INVITATIONS), href: `${base}/gostje?status=maybe` },
            { label: "Ne prihaja", value: stats.no, sub: countLabel(stats.no, INVITATIONS), href: `${base}/gostje?status=no` },
            { label: "Brez odgovora", value: stats.pending, sub: event.rsvpDeadline ? `rok: ${formatCountdown(event.rsvpDeadline)}` : countLabel(stats.pending, INVITATIONS), href: `${base}/gostje?status=pending` },
          ].map((s) => (
            <Link key={s.label} href={s.href} className="group border-line p-4 transition-colors hover:bg-canvas/60 sm:p-5">
              <div className="text-xs font-medium text-ink-3">{s.label}</div>
              <div className="mt-1.5 font-display text-[30px] leading-none tabular text-ink">{s.value}</div>
              <div className="mt-1.5 text-xs text-ink-3">{s.sub}</div>
            </Link>
          ))}
        </div>
        <div className="border-t border-line px-4 py-3.5 sm:px-5">
          <RsvpBar stats={stats} />
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-3">
            <span>
              {stats.invitations ? `Odgovorilo ${stats.invitations - stats.pending} od ${countLabel(stats.invitations, INVITATIONS)}` : "Še ni povabljenih gostov"}
            </span>
            {event.capacity && (
              <span className={cn(capacityPct! > 100 && "font-medium text-no")}>
                Kapaciteta: {confirmedPeople} / {event.capacity} ({capacityPct} %)
              </span>
            )}
          </div>
        </div>
      </Card>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="flex min-w-0 flex-col gap-6">
          {showSteps && (
            <Card>
              <CardHeader title="Priprava dogodka" description={`Opravljeno ${stepsDone} od ${steps.length}`} />
              <ol className="divide-y divide-line">
                {steps.map((s, i) => (
                  <li key={s.title}>
                    <Link href={s.href} className="flex items-center gap-4 px-5 py-3.5 transition-colors hover:bg-canvas/60">
                      <span
                        className={cn(
                          "flex size-7 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
                          s.done ? "border-pine-600 bg-pine-600 text-white" : "border-line-strong text-ink-3",
                        )}
                      >
                        {s.done ? <Check className="size-3.5" /> : i + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className={cn("block text-sm font-medium", s.done && "text-ink-3 line-through decoration-ink-3/40")}>{s.title}</span>
                        <span className="block text-xs text-ink-3">{s.text}</span>
                      </span>
                      <ArrowRight className="size-4 text-ink-3" />
                    </Link>
                  </li>
                ))}
              </ol>
            </Card>
          )}

          <Card>
            <CardHeader
              title="Zadnji odgovori"
              action={
                <Button asChild variant="ghost" size="sm">
                  <Link href={`${base}/gostje`}>
                    Vsi gostje <ArrowRight />
                  </Link>
                </Button>
              }
            />
            {recent.length === 0 ? (
              <CardBody className="text-sm text-ink-3">Ko bodo gostje odgovorili, se bodo odgovori prikazali tukaj, sproti.</CardBody>
            ) : (
              <ul className="divide-y divide-line">
                {recent.map((r) => (
                  <li key={r.id} className="flex items-start gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-medium">{r.name}</span>
                        <StatusBadge status={r.status} />
                        {(r.status === "yes" || r.status === "maybe") && <span className="text-xs text-ink-3">{countLabel(r.people, PEOPLE)}</span>}
                      </div>
                      {r.guestMessage && <p className="mt-1 line-clamp-2 text-[13px] text-ink-2">»{r.guestMessage}«</p>}
                    </div>
                    <span className="shrink-0 text-xs text-ink-3">{r.respondedAt && formatRelative(r.respondedAt)}</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <div className="grid gap-6 md:grid-cols-2">
            <Card>
              <CardHeader
                title="Kdo kaj prinese"
                description={contribSum.items ? `Pokrito ${contribSum.claimed} od ${contribSum.slots}` : undefined}
                action={
                  <Button asChild variant="ghost" size="icon-sm" aria-label="Odpri Kdo kaj prinese">
                    <Link href={`${base}/prispevki`}>
                      <ArrowRight />
                    </Link>
                  </Button>
                }
              />
              <CardBody>
                {contribSum.items === 0 ? (
                  <EmptyHint icon={HandPlatter} text="Dodajte jedi, pijačo ali opremo, ki jo lahko prinesejo gostje." href={`${base}/prispevki`} cta="Dodaj postavke" />
                ) : (
                  <>
                    <Progress value={contribSum.claimed} max={contribSum.slots} />
                    {openItems.length === 0 ? (
                      <p className="mt-3 text-sm text-yes">Vse je pokrito.</p>
                    ) : (
                      <ul className="mt-3 flex flex-col gap-2">
                        {openItems.map((i) => (
                          <li key={i.id} className="flex items-center justify-between gap-3 text-[13px]">
                            <span className="min-w-0 truncate">
                              {i.name} <span className="text-ink-3">· {categoryLabel(i.category)}</span>
                            </span>
                            <span className="shrink-0 tabular text-ink-2">
                              {i.claimed}/{i.slots}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </>
                )}
              </CardBody>
            </Card>

            <Card>
              <CardHeader
                title="Sedežni red"
                description={seatSum.tables ? `${countLabel(seatSum.tables, ["miza", "mizi", "mize", "miz"])} · ${countLabel(seatSum.seats, ["sedež", "sedeža", "sedeži", "sedežev"])}` : undefined}
                action={
                  <Button asChild variant="ghost" size="icon-sm" aria-label="Odpri sedežni red">
                    <Link href={`${base}/sedezni-red`}>
                      <ArrowRight />
                    </Link>
                  </Button>
                }
              />
              <CardBody>
                {seatSum.tables === 0 ? (
                  <EmptyHint icon={Armchair} text="Postavite mize v prostor in goste razporedite z vlečenjem." href={`${base}/sedezni-red`} cta="Odpri urejevalnik" />
                ) : (
                  <>
                    <Progress value={seatSum.assigned} max={Math.max(confirmedPeople + stats.attendeesMaybe, seatSum.assigned, 1)} />
                    <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                      <Mini label="Razporejenih" value={seatSum.assigned} />
                      <Mini label="Brez sedeža" value={Math.max(0, confirmedPeople - seatSum.assigned)} />
                      <Mini label="Prostih" value={Math.max(0, seatSum.seats - seatSum.assigned)} />
                    </div>
                    <p className="mt-3 text-xs text-ink-3">
                      {event.seatingVisibility === "hidden" ? "Gostje sedežnega reda še ne vidijo." : event.seatingVisibility === "own" ? "Gostje vidijo svoj sedež." : "Gostje vidijo celoten sedežni red."}
                    </p>
                  </>
                )}
              </CardBody>
            </Card>
          </div>
        </div>

        <aside className="flex flex-col gap-6">
          <Card className="overflow-hidden">
            <EventCover type={event.type} mediaId={event.coverMediaId} className="aspect-[16/8]" />
            <div className="flex flex-col gap-3 p-5 text-[13.5px]">
              <Detail icon={CalendarDays}>
                {formatDateLong(event.date)}
                {days >= 0 && !event.cancelledAt && <span className="text-ink-3"> · {formatCountdown(event.date)}</span>}
              </Detail>
              {event.startTime && <Detail icon={Clock}>{formatTimeRange(event.startTime, event.endTime)}</Detail>}
              {(event.locationName || event.address) && (
                <Detail icon={MapPin}>
                  <div>{event.locationName}</div>
                  {event.address && (
                    <a href={mapsUrl(event.locationName, event.address) ?? "#"} target="_blank" rel="noreferrer noopener" className="text-ink-2 underline decoration-line-strong underline-offset-2 hover:text-ink">
                      {event.address}
                    </a>
                  )}
                </Detail>
              )}
              {event.rsvpDeadline && <Detail icon={Hourglass}>Odgovor do {formatDateLong(event.rsvpDeadline)}</Detail>}
              {event.capacity && <Detail icon={Users}>Največ {countLabel(event.capacity, PEOPLE)}</Detail>}
              <div className="mt-1 border-t border-line pt-3">
                <div className="text-xs text-ink-3">Organizator</div>
                <div className="mt-0.5 font-medium">{event.organizerName}</div>
                <div className="mt-1 flex flex-col gap-0.5 text-ink-2">
                  {event.organizerPhone && (
                    <span className="flex items-center gap-1.5">
                      <Phone className="size-3.5 text-ink-3" /> {event.organizerPhone}
                    </span>
                  )}
                  {event.organizerEmail && (
                    <span className="flex items-center gap-1.5">
                      <Mail className="size-3.5 text-ink-3" /> {event.organizerEmail}
                    </span>
                  )}
                </div>
              </div>
              <Button asChild variant="secondary" size="sm" className="mt-1 w-fit">
                <Link href={`${base}/nastavitve`}>Uredi podrobnosti</Link>
              </Button>
            </div>
          </Card>

          <Card>
            <CardHeader
              title="Obvestila"
              action={
                <Button asChild variant="ghost" size="icon-sm" aria-label="Odpri obvestila">
                  <Link href={`${base}/obvestila`}>
                    <ArrowRight />
                  </Link>
                </Button>
              }
            />
            <CardBody>
              {announcements.length === 0 ? (
                <EmptyHint icon={Megaphone} text="Sporočite spremembe ure ali lokacije, navodila ali opomnike." href={`${base}/obvestila`} cta="Novo obvestilo" />
              ) : (
                <ul className="flex flex-col gap-3">
                  {announcements.slice(0, 3).map((a) => (
                    <li key={a.id} className="text-[13px]">
                      <div className="text-xs text-ink-3">
                        {announcementKindLabel(a.kind)} · {formatRelative(a.createdAt)}
                      </div>
                      <div className="mt-0.5 font-medium">{a.title}</div>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardBody className="flex flex-col gap-2.5 text-[13px]">
              <Link href={`${base}/proracun`} className="flex items-center justify-between gap-3 hover:text-ink">
                <span className="flex items-center gap-2 text-ink-2">
                  <Wallet className="size-4 text-ink-3" /> Proračun
                </span>
                <span className="tabular">
                  {formatMoney(spent, event.currency)}
                  {event.budgetCents != null && <span className="text-ink-3"> / {formatMoney(event.budgetCents, event.currency)}</span>}
                </span>
              </Link>
              <Link href={`${base}/galerija`} className="flex items-center justify-between gap-3 hover:text-ink">
                <span className="text-ink-2">Galerija</span>
                <span className="tabular text-ink-3">{countLabel(photoCount, ["fotografija", "fotografiji", "fotografije", "fotografij"])}</span>
              </Link>
            </CardBody>
          </Card>
        </aside>
      </div>
    </div>
  );
}

function Detail({ icon: Icon, children }: { icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <div className="flex items-start gap-2.5">
      <Icon className="mt-0.5 size-4 shrink-0 text-ink-3" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md bg-canvas px-2 py-2">
      <div className="font-display text-lg leading-none tabular">{value}</div>
      <div className="mt-1 text-[11px] text-ink-3">{label}</div>
    </div>
  );
}

function EmptyHint({ icon: Icon, text, href, cta }: { icon: React.ComponentType<{ className?: string }>; text: string; href: string; cta: string }) {
  return (
    <div className="flex flex-col items-start gap-3">
      <p className="flex items-start gap-2 text-[13px] leading-relaxed text-ink-2">
        <Icon className="mt-0.5 size-4 shrink-0 text-ink-3" />
        {text}
      </p>
      <Button asChild variant="secondary" size="sm">
        <Link href={href}>{cta}</Link>
      </Button>
    </div>
  );
}
