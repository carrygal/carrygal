"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, HandPlatter, Info, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Segmented } from "@/components/ui/controls";
import { CONTRIBUTION_CATEGORIES } from "@/lib/constants";
import { formatDate, countLabel, PEOPLE } from "@/lib/format";
import { mediaUrl } from "@/lib/media-url";
import { cn } from "@/lib/utils";
import { claimItemAction, unclaimItemAction } from "@/server/actions/rsvp";
import type { GuestView } from "@/server/guest";

type Item = NonNullable<GuestView["contributions"]>[number];

export function GuestContributions({
  items,
  token,
  canClaim,
  cannotClaimReason,
}: {
  items: Item[];
  token: string;
  canClaim: boolean;
  cannotClaimReason: string | null;
}) {
  const [filter, setFilter] = useState<"open" | "all">("all");
  const open = items.filter((i) => i.claims.length < i.slots);
  const mine = items.filter((i) => i.claims.some((c) => c.mine));
  const visible = filter === "open" ? open : items;
  const grouped = CONTRIBUTION_CATEGORIES.map((c) => ({ ...c, items: visible.filter((i) => i.category === c.value) })).filter((g) => g.items.length);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-ink-2">
          {open.length === 0 ? "Vse je že pokrito – hvala vsem!" : `Še potrebno: ${open.length} od ${items.length}`}
        </p>
        <Segmented
          size="sm"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "Vse" },
            { value: "open", label: "Še potrebno" },
          ]}
        />
      </div>
      {mine.length > 0 && (
        <div className="mt-4 rounded-lg border border-pine-200 bg-pine-50 px-4 py-3 text-sm text-pine-800">
          <span className="font-semibold">Prinesete: </span>
          {mine.map((m) => m.name).join(", ")}
        </div>
      )}
      {!canClaim && cannotClaimReason && open.length > 0 && (
        <div className="mt-4 flex items-start gap-2 rounded-lg bg-sunken px-4 py-3 text-[13px] text-ink-2">
          <Info className="mt-0.5 size-4 shrink-0" /> {cannotClaimReason}
        </div>
      )}
      <div className="mt-5 flex flex-col gap-6">
        {grouped.map((g) => (
          <section key={g.value}>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">{g.plural}</h3>
            <ul className="flex flex-col gap-2">
              {g.items.map((item) => (
                <ItemRow key={item.id} item={item} token={token} canClaim={canClaim} />
              ))}
            </ul>
          </section>
        ))}
        {grouped.length === 0 && <p className="py-6 text-center text-sm text-ink-3">Ni postavk za prikaz.</p>}
      </div>
    </div>
  );
}

function ItemRow({ item, token, canClaim }: { item: Item; token: string; canClaim: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [asking, setAsking] = useState(false);
  const [note, setNote] = useState("");
  const taken = item.claims.length;
  const full = taken >= item.slots;
  const mine = item.claims.some((c) => c.mine);
  const deadlinePassed = !!item.deadline && item.deadline < new Date().toISOString().slice(0, 10);
  const img = mediaUrl(item.imageMediaId, "sm");

  const claim = () =>
    start(async () => {
      const r = await claimItemAction(token, item.id, note);
      if (r?.ok) {
        toast.success(r.message ?? "Zabeleženo.");
        setAsking(false);
        setNote("");
      } else if (r) toast.error(r.error);
      router.refresh();
    });
  const unclaim = () =>
    start(async () => {
      const r = await unclaimItemAction(token, item.id);
      if (r?.ok) toast.success(r.message ?? "Preklicano.");
      else if (r) toast.error(r.error);
      router.refresh();
    });

  return (
    <li className={cn("rounded-lg border bg-surface p-3.5 transition-colors", mine ? "border-pine-300 ring-1 ring-pine-200" : "border-line")}>
      <div className="flex gap-3">
        {img && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={img} alt="" className="size-14 shrink-0 rounded-md object-cover" loading="lazy" />
        )}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className="text-[15px] font-semibold">{item.name}</span>
            {item.quantityLabel && <span className="text-[13px] text-ink-2">· {item.quantityLabel}</span>}
            {full ? (
              <Badge tone="yes">
                <Check /> Pokrito
              </Badge>
            ) : (
              <Badge tone="clay">Še {countLabel(item.slots - taken, PEOPLE)}</Badge>
            )}
          </div>
          {item.description && <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{item.description}</p>}
          {item.instructions && <p className="mt-1 text-[13px] leading-relaxed text-ink-3">{item.instructions}</p>}
          {item.deadline && <p className="mt-1 text-xs text-ink-3">Izberite do {formatDate(item.deadline)}</p>}
          {item.claims.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {item.claims.map((c, i) => (
                <li key={i} className={cn("rounded-full px-2 py-0.5 text-xs", c.mine ? "bg-pine-100 font-medium text-pine-800" : "bg-sunken text-ink-2")}>
                  {c.mine ? "Vi" : c.name ?? "Prevzeto"}
                  {c.note ? ` – ${c.note}` : ""}
                </li>
              ))}
            </ul>
          )}
          {/* progress dots */}
          <div className="mt-2.5 flex gap-1" aria-hidden>
            {Array.from({ length: Math.min(item.slots, 12) }).map((_, i) => (
              <span key={i} className={cn("h-1 flex-1 rounded-full", i < taken ? "bg-pine-500" : "bg-sunken")} />
            ))}
          </div>
        </div>
        <div className="shrink-0">
          {mine ? (
            <Button size="sm" variant="secondary" onClick={unclaim} loading={pending}>
              <X /> Prekliči
            </Button>
          ) : !full && canClaim && !deadlinePassed && !asking ? (
            <Button size="sm" onClick={() => setAsking(true)}>
              <HandPlatter /> Prinesem
            </Button>
          ) : null}
        </div>
      </div>
      {asking && (
        <div className="mt-3 flex flex-col gap-2 border-t border-line pt-3 sm:flex-row">
          <Input
            autoFocus
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Kaj točno prinesete? (neobvezno)"
            maxLength={200}
            className="h-9 flex-1"
            onKeyDown={(e) => e.key === "Enter" && claim()}
          />
          <div className="flex gap-2">
            <Button size="md" variant="ghost" onClick={() => setAsking(false)}>
              Prekliči
            </Button>
            <Button size="md" onClick={claim} loading={pending}>
              Potrdi
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
