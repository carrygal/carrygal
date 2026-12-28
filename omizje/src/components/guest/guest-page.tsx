import Link from "next/link";
import { Armchair, HandPlatter, Images, Megaphone, Pin, Users } from "lucide-react";
import type { GuestView } from "@/server/guest";
import { announcementKindLabel } from "@/lib/constants";
import { countLabel, formatRelative, PEOPLE } from "@/lib/format";
import { Badge } from "@/components/ui/badge";
import { LogoMark } from "@/components/brand/logo";
import { CopyButton } from "@/components/events/copy-button";
import { EventHero } from "./event-hero";
import { RsvpPanel } from "./rsvp-panel";
import { GuestContributions } from "./guest-contributions";
import { GuestSeating } from "./guest-seating";
import { GuestGallery } from "./guest-gallery";

export function GuestSection({ id, title, icon, children, aside }: { id?: string; title: string; icon: React.ReactNode; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <section id={id} className="border-line bg-surface px-5 py-7 sm:rounded-xl sm:border sm:px-9 sm:shadow-xs">
      <div className="mb-4 flex items-center justify-between gap-3">
        <h2 className="flex items-center gap-2.5 font-display text-[22px] font-medium">
          <span className="text-ink-3 [&_svg]:size-5">{icon}</span>
          {title}
        </h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

export function GuestPage({
  view,
  mode,
  token,
  invitation,
  shareUrl,
  icsUrl,
  isNew,
}: {
  view: GuestView;
  mode: "invitation" | "open" | "preview";
  token: string;
  invitation: { name: string; status: "pending" | "yes" | "no" | "maybe"; guestMessage: string | null; maxExtraGuests: number } | null;
  shareUrl: string;
  icsUrl: string | null;
  isNew?: boolean;
}) {
  const { event } = view;
  const status = invitation?.status ?? "pending";
  const attending = status === "yes" || status === "maybe";
  const hasTables = !!view.seating;

  return (
    <div className="min-h-dvh bg-canvas pb-16">
      <div className="mx-auto flex max-w-[720px] flex-col gap-3 sm:gap-5 sm:px-6 sm:pt-8">
        {isNew && (
          <div className="mx-4 mt-4 rounded-xl border border-pine-200 bg-pine-50 p-4 text-sm text-pine-800 sm:mx-0 sm:mt-0">
            <div className="font-semibold">Vaš odgovor je shranjen.</div>
            <p className="mt-1 leading-relaxed">To je vaša osebna povezava. Shranite jo med zaznamke – z njo lahko odgovor kadar koli spremenite.</p>
            <CopyButton text={shareUrl} label="Kopiraj mojo povezavo" size="sm" className="mt-3" />
          </div>
        )}

        <article className="overflow-hidden bg-surface sm:rounded-xl sm:border sm:border-line sm:shadow-sm">
          <EventHero event={event} greetingName={mode === "invitation" ? invitation?.name : null} icsUrl={icsUrl} shareUrl={shareUrl} />
          {!event.cancelledAt && (
            <div id="odgovor" className="border-t border-line bg-[linear-gradient(to_bottom,var(--color-canvas),transparent_70%)] px-5 py-7 sm:px-9">
              <RsvpPanel
                mode={mode}
                token={token}
                event={event}
                people={view.myPeople}
                currentStatus={status}
                currentMessage={invitation?.guestMessage ?? null}
                maxExtraAdults={invitation?.maxExtraGuests ?? 0}
                lockedReason={view.lockedReason}
              />
            </div>
          )}
        </article>

        {view.announcements.length > 0 && (
          <GuestSection title="Obvestila" icon={<Megaphone />}>
            <ul className="flex flex-col gap-3">
              {view.announcements.map((a) => (
                <li key={a.id} className={a.pinned ? "rounded-lg border border-clay-200 bg-clay-50/60 p-4" : "rounded-lg border border-line p-4"}>
                  <div className="flex flex-wrap items-center gap-2 text-xs text-ink-3">
                    {a.pinned && <Pin className="size-3.5 text-clay-600" />}
                    <Badge tone={a.kind === "location_change" || a.kind === "time_change" ? "clay" : "neutral"}>{announcementKindLabel(a.kind)}</Badge>
                    <span>{formatRelative(a.createdAt)}</span>
                  </div>
                  <div className="mt-2 text-[15px] font-semibold">{a.title}</div>
                  <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink-2">{a.body}</p>
                </li>
              ))}
            </ul>
          </GuestSection>
        )}

        {view.contributions && view.contributions.length > 0 && !event.cancelledAt && (
          <GuestSection id="prispevki" title="Kdo kaj prinese" icon={<HandPlatter />}>
            <GuestContributions
              items={view.contributions}
              token={token}
              canClaim={mode === "invitation" && attending}
              cannotClaimReason={
                mode === "preview"
                  ? "V predogledu izbira ni mogoča."
                  : mode === "open"
                    ? "Ko pošljete odgovor, lahko izberete, kaj boste prinesli."
                    : !attending
                      ? "Ko potrdite udeležbo, lahko izberete, kaj boste prinesli."
                      : null
              }
            />
          </GuestSection>
        )}

        {hasTables && view.seating && (
          <GuestSection id="sedezni-red" title="Sedežni red" icon={<Armchair />}>
            <GuestSeating seating={view.seating} />
          </GuestSection>
        )}

        {view.guestList && view.guestList.count > 0 && (
          <GuestSection title="Kdo pride" icon={<Users />} aside={<span className="text-sm text-ink-2 tabular">{countLabel(view.guestList.count, PEOPLE)}</span>}>
            {view.guestList.names ? (
              <ul className="flex flex-wrap gap-1.5">
                {view.guestList.names.map((n, i) => (
                  <li key={i} className="rounded-full bg-sunken px-3 py-1 text-[13px] text-ink-2">{n}</li>
                ))}
              </ul>
            ) : (
              <p className="text-sm text-ink-2">Potrjenih udeležencev: {view.guestList.count}.</p>
            )}
          </GuestSection>
        )}

        {view.photos && (
          <GuestSection id="galerija" title="Galerija" icon={<Images />}>
            <GuestGallery photos={view.photos} token={mode === "invitation" ? token : null} canUpload={mode === "invitation" && event.guestsCanUpload} />
          </GuestSection>
        )}

        <footer className="mt-4 flex flex-col items-center gap-3 px-6 text-center text-xs text-ink-3">
          {mode === "invitation" && (
            <p className="max-w-sm leading-relaxed">To je vaša osebna povezava do vabila. Ne delite je z drugimi – z njo je mogoče spremeniti vaš odgovor.</p>
          )}
          <Link href="/" className="inline-flex items-center gap-2 text-ink-3 hover:text-ink-2">
            <LogoMark className="size-5" /> Ustvarjeno z Omizjem
          </Link>
        </footer>
      </div>
    </div>
  );
}
