"use client";

import { useMemo, useState, useTransition } from "react";
import {
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Check,
  HandPlatter,
  ListChecks,
  MoreHorizontal,
  Pencil,
  Plus,
  Sparkles,
  Trash2,
  UserPlus,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Checkbox, Segmented, Switch } from "@/components/ui/controls";
import { ConfirmDialog, Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/menu";
import { EmptyState, Progress } from "@/components/ui/misc";
import { ImageUpload } from "@/components/image-upload";
import { CONTRIBUTION_CATEGORIES, categoryLabel } from "@/lib/constants";
import type { ContributionCategory } from "@/lib/db/schema";
import { formatDateShort, todayIso } from "@/lib/format";
import { mediaUrl } from "@/lib/media-url";
import type { SuggestedItem } from "@/lib/suggestions";
import { cn } from "@/lib/utils";
import {
  addSuggestedItemsAction,
  createItemAction,
  deleteItemAction,
  moveItemAction,
  organizerClaimAction,
  removeClaimAction,
  updateItemAction,
} from "@/server/actions/contributions";
import { setEventFlagAction } from "@/server/actions/events";
import type { ContributionWithClaims } from "@/server/queries";

type GuestOption = { id: string; name: string; status: "pending" | "yes" | "maybe" | "no" };
type Filter = "all" | "open" | "covered";

export function ContributionsManager({
  eventId,
  items,
  guests,
  suggestions,
  showContributions,
  showClaimerNames,
}: {
  eventId: string;
  items: ContributionWithClaims[];
  guests: GuestOption[];
  suggestions: SuggestedItem[];
  showContributions: boolean;
  showClaimerNames: boolean;
}) {
  const [filter, setFilter] = useState<Filter>("all");
  const [editing, setEditing] = useState<ContributionWithClaims | null>(null);
  const [newCategory, setNewCategory] = useState<ContributionCategory | null>(null);
  const [suggestOpen, setSuggestOpen] = useState(false);
  const [toDelete, setToDelete] = useState<ContributionWithClaims | null>(null);
  const [visible, setVisible] = useState(showContributions);
  const [names, setNames] = useState(showClaimerNames);
  const [pending, start] = useTransition();

  const totals = useMemo(() => {
    let slots = 0;
    let claimed = 0;
    let open = 0;
    for (const i of items) {
      slots += i.slots;
      claimed += Math.min(i.claims.length, i.slots);
      if (i.claims.length < i.slots) open++;
    }
    return { slots, claimed, open };
  }, [items]);

  const grouped = useMemo(() => {
    const filtered = items.filter((i) => (filter === "all" ? true : filter === "open" ? i.claims.length < i.slots : i.claims.length >= i.slots));
    return CONTRIBUTION_CATEGORIES.map((c) => ({ ...c, items: filtered.filter((i) => i.category === c.value) })).filter((g) => g.items.length);
  }, [items, filter]);

  function run(fn: () => Promise<{ ok: boolean; message?: string; error?: string } | null>) {
    start(async () => {
      const r = await fn();
      if (r?.ok) {
        if (r.message) toast.success(r.message);
      } else if (r) toast.error(r.error);
    });
  }

  function flag(name: "showContributions" | "showClaimerNames", v: boolean, set: (v: boolean) => void) {
    set(v);
    start(async () => {
      const r = await setEventFlagAction(eventId, name, v);
      if (!r?.ok) {
        set(!v);
        toast.error(r && !r.ok ? r.error : "Shranjevanje ni uspelo.");
      }
    });
  }

  const dialogOpen = !!editing || !!newCategory;

  return (
    <div className="flex flex-col gap-5">
      <Card className="flex flex-col gap-4 p-5 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0 flex-1 lg:max-w-md">
          <div className="flex items-baseline gap-3">
            <span className="font-display text-[30px] leading-none tabular">
              {totals.claimed}
              <span className="text-ink-3">/{totals.slots}</span>
            </span>
            <span className="text-sm text-ink-2">{items.length === 0 ? "Seznam je prazen" : totals.open ? `pokrito · odprtih postavk: ${totals.open}` : "vse je pokrito"}</span>
          </div>
          <Progress className="mt-3" value={totals.claimed} max={Math.max(totals.slots, 1)} tone={totals.open ? "pine" : "yes"} />
        </div>
        <div className="flex flex-col gap-2.5 text-[13px] sm:flex-row sm:gap-6">
          <label className="flex items-center gap-2.5">
            <Switch checked={visible} onCheckedChange={(v) => flag("showContributions", v, setVisible)} aria-label="Gostje vidijo seznam" />
            Gostje vidijo seznam
          </label>
          <label className={cn("flex items-center gap-2.5", !visible && "opacity-50")}>
            <Switch checked={names} disabled={!visible} onCheckedChange={(v) => flag("showClaimerNames", v, setNames)} aria-label="Prikaži imena" />
            Prikaži, kdo kaj prinese
          </label>
        </div>
      </Card>

      {items.length === 0 ? (
        <Card>
          <EmptyState
            icon={<HandPlatter />}
            title="Kdo kaj prinese"
            description="Naštejte, kaj potrebujete: jedi, pijačo, opremo ali pomoč. Gostje na vabilu izberejo, kaj prinesejo, in nihče ne prinese istega dvakrat."
            action={
              <>
                <Button onClick={() => setNewCategory("food")}>
                  <Plus /> Nova postavka
                </Button>
                {suggestions.length > 0 && (
                  <Button variant="secondary" onClick={() => setSuggestOpen(true)}>
                    <Sparkles /> Predlogi za ta dogodek
                  </Button>
                )}
              </>
            }
          />
        </Card>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <Segmented
              value={filter}
              onChange={setFilter}
              options={[
                { value: "all", label: `Vse (${items.length})` },
                { value: "open", label: `Še potrebno (${totals.open})` },
                { value: "covered", label: `Pokrito (${items.length - totals.open})` },
              ]}
            />
            <div className="flex gap-2">
              {suggestions.length > 0 && (
                <Button variant="secondary" onClick={() => setSuggestOpen(true)}>
                  <Sparkles /> Predlogi
                </Button>
              )}
              <Button onClick={() => setNewCategory("food")}>
                <Plus /> Nova postavka
              </Button>
            </div>
          </div>

          {grouped.length === 0 && (
            <Card>
              <EmptyState compact icon={<ListChecks />} title={filter === "open" ? "Vse je pokrito" : "Ni pokritih postavk"} />
            </Card>
          )}

          {grouped.map((g) => (
            <section key={g.value}>
              <div className="mb-2 flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-[0.08em] text-ink-3">{g.plural}</h2>
                <button type="button" className="flex items-center gap-1 text-xs font-medium text-ink-3 hover:text-ink" onClick={() => setNewCategory(g.value)}>
                  <Plus className="size-3.5" /> Dodaj
                </button>
              </div>
              <ul className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface shadow-xs">
                {g.items.map((item) => (
                  <ItemRow
                    key={item.id}
                    item={item}
                    guests={guests}
                    busy={pending}
                    onEdit={() => setEditing(item)}
                    onDelete={() => setToDelete(item)}
                    onMove={(d) => run(() => moveItemAction(eventId, item.id, d))}
                    onClaim={(input) => run(() => organizerClaimAction(eventId, item.id, input))}
                    onRemoveClaim={(id) => run(() => removeClaimAction(eventId, id))}
                  />
                ))}
              </ul>
            </section>
          ))}
        </>
      )}

      <Dialog
        open={dialogOpen}
        onOpenChange={(v) => {
          if (!v) {
            setEditing(null);
            setNewCategory(null);
          }
        }}
      >
        <DialogContent title={editing ? "Uredi postavko" : "Nova postavka"} size="md">
          {dialogOpen && (
            <ItemForm
              key={editing?.id ?? `new-${newCategory}`}
              eventId={eventId}
              item={editing}
              defaultCategory={newCategory ?? "food"}
              onDone={() => {
                setEditing(null);
                setNewCategory(null);
              }}
            />
          )}
        </DialogContent>
      </Dialog>

      <SuggestionsDialog open={suggestOpen} onOpenChange={setSuggestOpen} eventId={eventId} suggestions={suggestions} existing={items.map((i) => i.name.toLowerCase())} />

      <ConfirmDialog
        open={!!toDelete}
        onOpenChange={(v) => !v && setToDelete(null)}
        title={`Odstranim »${toDelete?.name ?? ""}«?`}
        description={toDelete?.claims.length ? `Postavko je izbralo ${toDelete.claims.length} gostov. Njihove izbire bodo izbrisane.` : "Postavka bo odstranjena s seznama."}
        confirmLabel="Odstrani"
        destructive
        onConfirm={() => {
          const id = toDelete!.id;
          setToDelete(null);
          run(() => deleteItemAction(eventId, id));
        }}
      />
    </div>
  );
}

function ItemRow({
  item,
  guests,
  busy,
  onEdit,
  onDelete,
  onMove,
  onClaim,
  onRemoveClaim,
}: {
  item: ContributionWithClaims;
  guests: GuestOption[];
  busy: boolean;
  onEdit: () => void;
  onDelete: () => void;
  onMove: (d: -1 | 1) => void;
  onClaim: (input: { invitationId: string | null; claimantName: string; note: string }) => void;
  onRemoveClaim: (claimId: string) => void;
}) {
  const left = item.slots - item.claims.length;
  const covered = left <= 0;
  const expired = !!item.deadline && todayIso() > item.deadline;
  return (
    <li className="flex gap-4 px-4 py-3.5 sm:px-5">
      {item.imageMediaId && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={mediaUrl(item.imageMediaId, "sm")!} alt="" className="size-14 shrink-0 rounded-md object-cover" />
      )}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-medium">{item.name}</span>
          {item.quantityLabel && <span className="text-[13px] text-ink-3">{item.quantityLabel}</span>}
          {covered ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-yes-soft px-2 py-0.5 text-[11.5px] font-medium text-yes">
              <Check className="size-3" /> Pokrito
            </span>
          ) : (
            <span className="rounded-full bg-sunken px-2 py-0.5 text-[11.5px] font-medium tabular text-ink-2">
              {item.claims.length}/{item.slots}
            </span>
          )}
          {item.deadline && (
            <span className={cn("inline-flex items-center gap-1 text-[11.5px]", expired ? "text-no" : "text-ink-3")}>
              <CalendarClock className="size-3" /> do {formatDateShort(item.deadline, false)}
            </span>
          )}
        </div>
        {item.description && <p className="mt-0.5 text-[13px] text-ink-2">{item.description}</p>}
        {item.instructions && <p className="mt-0.5 text-[12.5px] italic text-ink-3">{item.instructions}</p>}
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {item.claims.map((c) => (
            <span key={c.id} className="group inline-flex max-w-full items-center gap-1 rounded-full border border-line bg-canvas py-0.5 pl-2.5 pr-1 text-xs">
              <span className="truncate font-medium">{c.invitationName ?? c.claimantName}</span>
              {c.note && <span className="truncate text-ink-3">· {c.note}</span>}
              <button
                type="button"
                className="rounded-full p-0.5 text-ink-3 hover:bg-line hover:text-ink"
                aria-label={`Odstrani izbiro: ${c.invitationName ?? c.claimantName}`}
                disabled={busy}
                onClick={() => onRemoveClaim(c.id)}
              >
                <X className="size-3" />
              </button>
            </span>
          ))}
          {!covered && <ClaimPopover guests={guests.filter((g) => !item.claims.some((c) => c.invitationId === g.id))} onClaim={onClaim} />}
        </div>
      </div>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon-sm" aria-label={`Možnosti za ${item.name}`}>
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent>
          <DropdownMenuItem onSelect={onEdit}>
            <Pencil /> Uredi
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onMove(-1)}>
            <ArrowUp /> Premakni gor
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onMove(1)}>
            <ArrowDown /> Premakni dol
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem destructive onSelect={onDelete}>
            <Trash2 /> Odstrani
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </li>
  );
}

function ClaimPopover({ guests, onClaim }: { guests: GuestOption[]; onClaim: (input: { invitationId: string | null; claimantName: string; note: string }) => void }) {
  const [open, setOpen] = useState(false);
  const [who, setWho] = useState("me");
  const [other, setOther] = useState("");
  const [note, setNote] = useState("");
  const eligible = guests.filter((g) => g.status !== "no");
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" className="inline-flex items-center gap-1 rounded-full border border-dashed border-line-strong px-2.5 py-0.5 text-xs text-ink-2 hover:border-ink-3 hover:text-ink">
          <UserPlus className="size-3" /> Zabeleži
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-72 p-3">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (who === "other" && !other.trim()) return;
            onClaim({
              invitationId: who === "me" || who === "other" ? null : who,
              claimantName: who === "other" ? other : "",
              note,
            });
            setOpen(false);
            setNote("");
            setOther("");
          }}
        >
          <div className="text-[13px] font-medium">Kdo prinese?</div>
          <NativeSelect value={who} onChange={(e) => setWho(e.target.value)} aria-label="Kdo prinese">
            <option value="me">Jaz (organizator)</option>
            {eligible.length > 0 && (
              <optgroup label="Gostje">
                {eligible.map((g) => (
                  <option key={g.id} value={g.id}>
                    {g.name}
                    {g.status === "pending" ? " (brez odgovora)" : g.status === "maybe" ? " (morda)" : ""}
                  </option>
                ))}
              </optgroup>
            )}
            <option value="other">Nekdo drug …</option>
          </NativeSelect>
          {who === "other" && <Input value={other} onChange={(e) => setOther(e.target.value)} placeholder="Ime" maxLength={120} autoFocus aria-label="Ime" />}
          <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Opomba, npr. čokoladna" maxLength={200} aria-label="Opomba" />
          <Button type="submit" size="sm">
            Zabeleži
          </Button>
        </form>
      </PopoverContent>
    </Popover>
  );
}

function ItemForm({
  eventId,
  item,
  defaultCategory,
  onDone,
}: {
  eventId: string;
  item: ContributionWithClaims | null;
  defaultCategory: ContributionCategory;
  onDone: () => void;
}) {
  const [category, setCategory] = useState<ContributionCategory>(item?.category ?? defaultCategory);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[] | undefined>>({});
  const [pending, start] = useTransition();
  const minSlots = Math.max(1, item?.claims.length ?? 1);

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        const fd = new FormData(e.currentTarget);
        const input = {
          category,
          name: String(fd.get("name") ?? ""),
          description: String(fd.get("description") ?? ""),
          quantityLabel: String(fd.get("quantityLabel") ?? ""),
          slots: String(fd.get("slots") ?? "1"),
          deadline: String(fd.get("deadline") ?? ""),
          instructions: String(fd.get("instructions") ?? ""),
          imageMediaId: String(fd.get("imageMediaId") ?? ""),
        };
        setError(null);
        start(async () => {
          const r = item ? await updateItemAction(eventId, item.id, input as never) : await createItemAction(eventId, input as never);
          if (r?.ok) {
            toast.success(r.message ?? "Shranjeno.");
            onDone();
          } else if (r) {
            setError(r.error);
            setFieldErrors(r.fieldErrors ?? {});
          }
        });
      }}
    >
      {error && <div className="rounded-md border border-no/20 bg-no-soft px-3 py-2 text-sm text-no">{error}</div>}
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium">Kategorija</span>
        <div className="flex flex-wrap gap-1.5">
          {CONTRIBUTION_CATEGORIES.map((c) => (
            <button
              key={c.value}
              type="button"
              aria-pressed={category === c.value}
              onClick={() => setCategory(c.value)}
              className={cn(
                "rounded-full border px-3 py-1 text-[13px] transition-colors",
                category === c.value ? "border-pine-700 bg-pine-50 font-medium text-pine-800" : "border-line text-ink-2 hover:border-line-strong",
              )}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_160px]">
        <Field label="Kaj" htmlFor="item-name" error={fieldErrors.name?.[0]}>
          <Input id="item-name" name="name" defaultValue={item?.name ?? ""} placeholder={category === "drinks" ? "npr. Domače vino" : category === "equipment" ? "npr. Zložljive mize" : "npr. Krompirjeva solata"} maxLength={120} required autoFocus />
        </Field>
        <Field label="Količina" htmlFor="item-qty" optional error={fieldErrors.quantityLabel?.[0]}>
          <Input id="item-qty" name="quantityLabel" defaultValue={item?.quantityLabel ?? ""} placeholder="za 8 oseb" maxLength={60} />
        </Field>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          label="Koliko gostov lahko prinese"
          htmlFor="item-slots"
          hint={item?.claims.length ? `Izbralo že: ${item.claims.length}` : "npr. 3, če potrebujete tri solate"}
          error={fieldErrors.slots?.[0]}
        >
          <Input id="item-slots" name="slots" type="number" inputMode="numeric" min={minSlots} max={100} defaultValue={item?.slots ?? 1} required />
        </Field>
        <Field label="Rok za izbiro" htmlFor="item-deadline" optional error={fieldErrors.deadline?.[0]}>
          <Input id="item-deadline" name="deadline" type="date" defaultValue={item?.deadline ?? ""} />
        </Field>
      </div>
      <Field label="Opis" htmlFor="item-desc" optional error={fieldErrors.description?.[0]}>
        <Textarea id="item-desc" name="description" rows={2} defaultValue={item?.description ?? ""} maxLength={1000} placeholder="Kaj natančno potrebujete" />
      </Field>
      <Field label="Navodila" htmlFor="item-instr" optional hint="npr. Prinesite v posodi, ki jo lahko pustite." error={fieldErrors.instructions?.[0]}>
        <Textarea id="item-instr" name="instructions" rows={2} defaultValue={item?.instructions ?? ""} maxLength={1000} />
      </Field>
      <div className="flex flex-col gap-1.5">
        <span className="text-[13px] font-medium">
          Slika <span className="font-normal text-ink-3">· neobvezno</span>
        </span>
        <ImageUpload name="imageMediaId" kind="contribution" eventId={eventId} defaultMediaId={item?.imageMediaId} aspect="square" label="Dodaj sliko" />
      </div>
      <DialogFooter>
        <Button type="submit" loading={pending}>
          {item ? "Shrani" : "Dodaj postavko"}
        </Button>
      </DialogFooter>
    </form>
  );
}

function SuggestionsDialog({
  open,
  onOpenChange,
  eventId,
  suggestions,
  existing,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  eventId: string;
  suggestions: SuggestedItem[];
  existing: string[];
}) {
  const available = suggestions.filter((s) => !existing.includes(s.name.toLowerCase()));
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [pending, start] = useTransition();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title="Predlogi" description="Izberite postavke, ki jih želite dodati. Pozneje jih lahko uredite." size="md">
        {available.length === 0 ? (
          <p className="text-sm text-ink-2">Vse predlagane postavke so že na seznamu.</p>
        ) : (
          <ul className="flex flex-col divide-y divide-line rounded-lg border border-line">
            {available.map((s) => (
              <li key={s.key}>
                <label className="flex cursor-pointer items-center gap-3 px-3 py-2.5">
                  <Checkbox
                    checked={picked.has(s.key)}
                    onCheckedChange={(v) =>
                      setPicked((p) => {
                        const n = new Set(p);
                        if (v === true) n.add(s.key);
                        else n.delete(s.key);
                        return n;
                      })
                    }
                  />
                  <span className="min-w-0 flex-1">
                    <span className="text-sm">{s.name}</span>
                    {s.quantityLabel && <span className="text-[13px] text-ink-3"> · {s.quantityLabel}</span>}
                  </span>
                  <span className="text-xs text-ink-3">
                    {categoryLabel(s.category)}
                    {s.slots > 1 ? ` · ×${s.slots}` : ""}
                  </span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <DialogFooter>
          <Button variant="secondary" onClick={() => setPicked(new Set(available.map((s) => s.key)))} disabled={!available.length}>
            Izberi vse
          </Button>
          <Button
            disabled={!picked.size}
            loading={pending}
            onClick={() =>
              start(async () => {
                const r = await addSuggestedItemsAction(eventId, [...picked]);
                if (r?.ok) {
                  toast.success(r.message);
                  setPicked(new Set());
                  onOpenChange(false);
                } else if (r) toast.error(r.error);
              })
            }
          >
            Dodaj ({picked.size})
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
