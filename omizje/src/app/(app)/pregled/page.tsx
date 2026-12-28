import type { Metadata } from "next";
import Link from "next/link";
import { and, desc, eq, isNotNull } from "drizzle-orm";
import { AlertTriangle, Armchair, ArrowRight, CalendarClock, CalendarPlus, HandPlatter, Plus, Send, Users } from "lucide-react";
import { db, schema } from "@/lib/db";
import { requireUser } from "@/lib/auth/session";
import { getContributionSummaries, getEventStats, getSeatingSummaries, listEventsForUser } from "@/server/queries";
import { Button } from "@/components/ui/button";
import { Card, CardHeader } from "@/components/ui/card";
import { EmptyState, StatusBadge } from "@/components/ui/misc";
import { EventCard } from "@/components/events/event-card";
import { EventCover } from "@/components/events/event-cover";
import { RsvpBar } from "@/components/events/rsvp-bar";
import { countLabel, daysUntil, formatCountdown, formatDateLong, formatRelative, formatTimeRange, PEOPLE, todayIso } from "@/lib/format";
import { eventTypeLabel } from "@/lib/constants";

export const metadata: Metadata = { title: "Pregled" };

function greeting() {
  const h = Number(new Intl.DateTimeFormat("en-GB", { hour: "numeric", timeZone: "Europe/Ljubljana" }).format(new Date()));
  if (h < 10) return "Dobro jutro";
  if (h < 18) return "Dober dan";
  return "Dober večer";
}

export default async function DashboardPage() {
  const user = await requireUser();
  const all = await listEventsForUser(user.id);
  const today = todayIso();
  const upcoming = all.filter((e) => e.date >= today && !e.cancelledAt);
  const ids = upcoming.map((e) => e.id);
  const [stats, contrib, seating] = await Promise.all([getEventStats(ids), getContributionSummaries(ids), getSeatingSummaries(ids)]);

  const recent = await db
    .select({
      id: schema.invitations.id,
      name: schema.invitations.name,
      status: schema.invitations.status,
      respondedAt: schema.invitations.respondedAt,
      eventId: schema.events.id,
      eventTitle: schema.events.title,
    })
    .from(schema.invitations)
    .innerJoin(schema.events, eq(schema.events.id, schema.invitations.eventId))
    .where(and(eq(schema.events.ownerId, user.id), isNotNull(schema.invitations.respondedAt)))
    .orderBy(desc(schema.invitations.respondedAt))
    .limit(8);

  const firstName = user.name.split(/\s+/)[0];

  if (all.length === 0) {
    return (
      <div className="mx-auto w-full max-w-[1200px] px-4 py-8 sm:px-8 sm:py-10">
        <h1 className="font-display text-[32px] font-medium">{greeting()}, {firstName}</h1>
        <Card className="mt-8">
          <EmptyState
            icon={<CalendarPlus />}
            title="Ustvarite svoj prvi dogodek"
            description="V nekaj korakih pripravite vabilo, ga delite z gosti in spremljajte, kdo pride, kdo kaj prinese in kje kdo sedi."
            action={
              <Button asChild size="lg">
                <Link href="/dogodki/nov">
                  <Plus /> Nov dogodek
                </Link>
              </Button>
            }
          />
          <div className="grid border-t border-line sm:grid-cols-3">
            {[
              { icon: Send, t: "Povabite", d: "Delite osebne povezave ali eno skupno povezavo. Gostje ne potrebujejo računa." },
              { icon: HandPlatter, t: "Uskladite", d: "Gostje izberejo, kaj prinesejo. Takoj vidite, kaj še manjka." },
              { icon: Armchair, t: "Razporedite", d: "Narišite prostor, postavite mize in z vlečenjem razporedite goste." },
            ].map((s) => (
              <div key={s.t} className="border-line p-6 sm:border-l sm:first:border-l-0 max-sm:border-t max-sm:first:border-t-0">
                <s.icon className="size-5 text-pine-600" />
                <div className="mt-3 text-sm font-semibold">{s.t}</div>
                <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{s.d}</p>
              </div>
            ))}
          </div>
        </Card>
      </div>
    );
  }

  const next = upcoming[0];
  const others = upcoming.slice(1, 7);

  // Attention items, derived from live data.
  const attention: { eventId: string; href: string; text: string; tone: "warn" | "info" }[] = [];
  for (const e of upcoming) {
    const s = stats.get(e.id)!;
    const c = contrib.get(e.id)!;
    const seat = seating.get(e.id)!;
    if (e.rsvpDeadline && s.pending > 0) {
      const d = daysUntil(e.rsvpDeadline);
      if (d >= 0 && d <= 7) attention.push({ eventId: e.id, href: `/dogodki/${e.id}/gostje?status=pending`, tone: "warn", text: `${e.title}: ${s.pending} brez odgovora, rok poteče ${formatCountdown(e.rsvpDeadline)}` });
      if (d < 0) attention.push({ eventId: e.id, href: `/dogodki/${e.id}/gostje?status=pending`, tone: "warn", text: `${e.title}: rok za odgovor je potekel, ${s.pending} brez odgovora` });
    }
    if (e.capacity && s.attendeesYes > e.capacity) attention.push({ eventId: e.id, href: `/dogodki/${e.id}/gostje`, tone: "warn", text: `${e.title}: potrjenih je ${s.attendeesYes} oseb, kapaciteta je ${e.capacity}` });
    if (c.openItems > 0 && daysUntil(e.date) <= 14) attention.push({ eventId: e.id, href: `/dogodki/${e.id}/prispevki`, tone: "info", text: `${e.title}: ${c.openItems} ${c.openItems === 1 ? "postavka še ni pokrita" : "postavk še ni pokritih"}` });
    if (seat.tables > 0 && s.attendeesYes > seat.assigned) attention.push({ eventId: e.id, href: `/dogodki/${e.id}/sedezni-red`, tone: "info", text: `${e.title}: ${s.attendeesYes - seat.assigned} potrjenih gostov še nima sedeža` });
  }

  const ns = stats.get(next.id)!;
  const nc = contrib.get(next.id)!;
  const nseat = seating.get(next.id)!;

  return (
    <div className="mx-auto w-full max-w-[1200px] px-4 py-8 sm:px-8 sm:py-10">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-[32px] font-medium leading-tight">{greeting()}, {firstName}</h1>
          <p className="mt-1 text-sm text-ink-2">
            {upcoming.length === 0 ? "Nimate prihajajočih dogodkov." : `Prihajajoči dogodki: ${upcoming.length}`}
          </p>
        </div>
        <Button asChild>
          <Link href="/dogodki/nov">
            <Plus /> Nov dogodek
          </Link>
        </Button>
      </div>

      {next ? (
        <Card className="mt-8 overflow-hidden">
          <div className="grid md:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
            <Link href={`/dogodki/${next.id}`} className="group relative block">
              <EventCover type={next.type} mediaId={next.coverMediaId} className="aspect-[16/9] h-full md:aspect-auto md:min-h-72" iconSize="lg" />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-ink/70 via-ink/25 to-transparent p-5 text-white">
                <div className="text-xs font-medium uppercase tracking-[0.08em] text-white/80">Naslednji dogodek · {formatCountdown(next.date)}</div>
                <div className="mt-1 font-display text-2xl font-medium leading-snug">{next.title}</div>
                <div className="mt-1 text-sm text-white/85">
                  {formatDateLong(next.date)}
                  {next.startTime ? ` · ${formatTimeRange(next.startTime, next.endTime)}` : ""}
                </div>
              </div>
            </Link>
            <div className="flex flex-col p-5 sm:p-6">
              <div className="text-xs font-medium text-ink-3">{eventTypeLabel(next.type, next.customTypeLabel)}{next.locationName ? ` · ${next.locationName}` : ""}</div>
              <div className="mt-4 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line">
                {[
                  { label: "Prihaja", value: countLabel(ns.attendeesYes, PEOPLE), sub: ns.childrenYes ? `od tega otrok: ${ns.childrenYes}` : `${ns.yes} od ${ns.invitations} vabil` },
                  { label: "Brez odgovora", value: String(ns.pending), sub: ns.maybe ? `morda: ${ns.maybe}` : "vabil" },
                  { label: "Kdo kaj prinese", value: nc.items ? `${nc.claimed}/${nc.slots}` : "—", sub: nc.items ? (nc.openItems ? `odprto: ${nc.openItems}` : "vse pokrito") : "ni postavk" },
                  { label: "Sedežni red", value: nseat.tables ? `${nseat.assigned}/${ns.attendeesYes}` : "—", sub: nseat.tables ? "razporejenih" : "še ni načrta" },
                ].map((s) => (
                  <div key={s.label} className="bg-surface p-3.5">
                    <div className="text-xs text-ink-3">{s.label}</div>
                    <div className="mt-1 font-display text-[22px] leading-none tabular">{s.value}</div>
                    <div className="mt-1 text-[11.5px] text-ink-3">{s.sub}</div>
                  </div>
                ))}
              </div>
              <RsvpBar stats={ns} className="mt-4" />
              <div className="mt-auto flex flex-wrap gap-2 pt-5">
                <Button asChild variant="secondary" size="sm">
                  <Link href={`/dogodki/${next.id}/gostje`}>
                    <Users /> Gostje
                  </Link>
                </Button>
                <Button asChild variant="secondary" size="sm">
                  <Link href={`/dogodki/${next.id}/prispevki`}>
                    <HandPlatter /> Kdo kaj prinese
                  </Link>
                </Button>
                <Button asChild variant="secondary" size="sm">
                  <Link href={`/dogodki/${next.id}/sedezni-red`}>
                    <Armchair /> Sedežni red
                  </Link>
                </Button>
                <Button asChild size="sm" className="ml-auto">
                  <Link href={`/dogodki/${next.id}`}>
                    Odpri <ArrowRight />
                  </Link>
                </Button>
              </div>
            </div>
          </div>
        </Card>
      ) : (
        <Card className="mt-8">
          <EmptyState
            icon={<CalendarClock />}
            title="Ni prihajajočih dogodkov"
            description="Pretekli dogodki so shranjeni v razdelku Moji dogodki. Ustvarite novega ali podvojite preteklega."
            action={
              <>
                <Button asChild>
                  <Link href="/dogodki/nov"><Plus /> Nov dogodek</Link>
                </Button>
                <Button asChild variant="secondary">
                  <Link href="/dogodki?pogled=pretekli">Pretekli dogodki</Link>
                </Button>
              </>
            }
          />
        </Card>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0">
          {others.length > 0 && (
            <>
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-[15px] font-semibold">Tudi prihaja</h2>
                <Link href="/dogodki" className="text-[13px] font-medium text-ink-2 hover:text-ink">Vsi dogodki →</Link>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                {others.map((e) => (
                  <EventCard key={e.id} event={e} stats={stats.get(e.id)!} />
                ))}
              </div>
            </>
          )}
          {attention.length > 0 && (
            <Card className={others.length ? "mt-6" : ""}>
              <CardHeader title="Potrebuje pozornost" icon={<AlertTriangle />} />
              <ul className="divide-y divide-line">
                {attention.slice(0, 8).map((a, i) => (
                  <li key={i}>
                    <Link href={a.href} className="flex items-center gap-3 px-5 py-3 text-sm transition-colors hover:bg-canvas">
                      <span className={a.tone === "warn" ? "size-1.5 rounded-full bg-maybe" : "size-1.5 rounded-full bg-pine-400"} />
                      <span className="min-w-0 flex-1">{a.text}</span>
                      <ArrowRight className="size-4 text-ink-3" />
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {others.length === 0 && attention.length === 0 && next && (
            <Card>
              <EmptyState compact icon={<CalendarClock />} title="Vse je pod nadzorom" description="Za prihajajoče dogodke trenutno ni odprtih opozoril." />
            </Card>
          )}
        </div>
        <Card className="h-fit">
          <CardHeader title="Zadnji odgovori" />
          {recent.length === 0 ? (
            <EmptyState compact title="Še ni odgovorov" description="Ko bodo gostje odgovorili na vabila, se bodo odgovori prikazali tukaj." />
          ) : (
            <ul className="divide-y divide-line">
              {recent.map((r) => (
                <li key={r.id}>
                  <Link href={`/dogodki/${r.eventId}/gostje`} className="flex items-start gap-3 px-5 py-3 transition-colors hover:bg-canvas">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium">{r.name}</div>
                      <div className="truncate text-xs text-ink-3">{r.eventTitle} · {r.respondedAt ? formatRelative(r.respondedAt) : ""}</div>
                    </div>
                    <StatusBadge status={r.status} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
