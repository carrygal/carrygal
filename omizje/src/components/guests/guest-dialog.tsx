"use client";

import { useState, useTransition } from "react";
import { Baby, ChevronDown, Crown, GripVertical, Plus, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Field, Input, NativeSelect, Textarea } from "@/components/ui/input";
import { Checkbox, Segmented } from "@/components/ui/controls";
import { DIETARY_OPTIONS } from "@/lib/constants";
import type { GuestGroup, InvitationStatus } from "@/lib/db/schema";
import { cn } from "@/lib/utils";
import { createGuestAction, updateGuestAction } from "@/server/actions/guests";
import type { GuestRow } from "@/server/queries";

type Member = { key: string; id: string | null; name: string; isChild: boolean; dietary: string[]; allergies: string; addedBy: "organizer" | "guest" };

let seq = 0;
const k = () => `m${++seq}`;

export function GuestDialog({
  open,
  onOpenChange,
  eventId,
  guest,
  groups,
  settings,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  eventId: string;
  guest: GuestRow | null;
  groups: GuestGroup[];
  settings: { allowPlusOnes: boolean; defaultPlusOnes: number; allowChildren: boolean; collectDietary: boolean };
  onSaved?: (created: { id: string; token: string } | null) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent title={guest ? "Uredi gosta" : "Dodaj gosta"} description={guest ? undefined : "Dodajte posameznika ali celo gospodinjstvo na eno vabilo."} size="lg">
        {open && <GuestForm key={guest?.id ?? "new"} eventId={eventId} guest={guest} groups={groups} settings={settings} onDone={(c) => { onOpenChange(false); onSaved?.(c); }} />}
      </DialogContent>
    </Dialog>
  );
}

function GuestForm({
  eventId,
  guest,
  groups,
  settings,
  onDone,
}: {
  eventId: string;
  guest: GuestRow | null;
  groups: GuestGroup[];
  settings: { allowPlusOnes: boolean; defaultPlusOnes: number; allowChildren: boolean; collectDietary: boolean };
  onDone: (created: { id: string; token: string } | null) => void;
}) {
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [members, setMembers] = useState<Member[]>(() =>
    guest
      ? guest.attendees.map((a) => ({ key: k(), id: a.id, name: a.name, isChild: a.isChild, dietary: a.dietary, allergies: a.allergies ?? "", addedBy: a.addedBy }))
      : [{ key: k(), id: null, name: "", isChild: false, dietary: [], allergies: "", addedBy: "organizer" }],
  );
  const [label, setLabel] = useState(guest && guest.attendees[0]?.name !== guest.name ? guest.name : "");
  const [email, setEmail] = useState(guest?.email ?? "");
  const [phone, setPhone] = useState(guest?.phone ?? "");
  const [groupId, setGroupId] = useState(guest?.groupId ?? "");
  const [isVip, setIsVip] = useState(guest?.isVip ?? false);
  const [note, setNote] = useState(guest?.privateNote ?? "");
  const [extra, setExtra] = useState(String(guest?.maxExtraGuests ?? (settings.allowPlusOnes ? settings.defaultPlusOnes : 0)));
  const [status, setStatus] = useState<InvitationStatus>(guest?.status ?? "pending");
  const [more, setMore] = useState(!!guest && (!!guest.privateNote || !!label));
  const [dietOpen, setDietOpen] = useState<string | null>(null);

  const primaryName = members[0]?.name.trim() ?? "";

  function save() {
    setError(null);
    if (!primaryName) return setError("Vpišite ime gosta.");
    if (members.some((m) => !m.name.trim())) return setError("Vpišite ime vsake osebe ali jo odstranite.");
    const payload = {
      name: label.trim() || primaryName,
      email,
      phone,
      groupId,
      isVip,
      privateNote: note,
      maxExtraGuests: settings.allowPlusOnes ? Number(extra) || 0 : guest?.maxExtraGuests ?? 0,
      status,
      members: members.map((m) => ({ id: m.id, name: m.name, isChild: m.isChild, dietary: m.dietary as never[], allergies: m.allergies })),
    };
    start(async () => {
      const r = guest ? await updateGuestAction(eventId, guest.id, payload) : await createGuestAction(eventId, payload);
      if (r?.ok) {
        toast.success(r.message ?? "Shranjeno.");
        onDone(!guest && r.data ? (r.data as { id: string; token: string }) : null);
      } else setError(r && !r.ok ? r.error : "Shranjevanje ni uspelo.");
    });
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
      className="flex flex-col gap-5"
    >
      <div>
        <div className="mb-2 flex items-baseline justify-between">
          <span className="text-[13px] font-medium">Osebe na vabilu</span>
          <span className="text-xs text-ink-3">Prva oseba je glavni stik.</span>
        </div>
        <ul className="flex flex-col gap-2">
          {members.map((m, i) => (
            <li key={m.key} className="rounded-lg border border-line bg-surface p-2.5">
              <div className="flex items-center gap-2">
                <GripVertical className="size-4 shrink-0 text-line-strong" aria-hidden />
                <Input
                  value={m.name}
                  autoFocus={i === 0 && !guest}
                  onChange={(e) => setMembers((ms) => ms.map((x) => (x.key === m.key ? { ...x, name: e.target.value } : x)))}
                  placeholder={i === 0 ? "Ime in priimek" : m.isChild ? "Ime otroka" : "Ime in priimek"}
                  maxLength={120}
                  className="h-9 flex-1"
                  aria-label={`Oseba ${i + 1}`}
                />
                <label className="flex shrink-0 cursor-pointer items-center gap-1.5 text-[13px] text-ink-2">
                  <Checkbox checked={m.isChild} onCheckedChange={(v) => setMembers((ms) => ms.map((x) => (x.key === m.key ? { ...x, isChild: v === true } : x)))} />
                  Otrok
                </label>
                {settings.collectDietary && (
                  <Button type="button" variant="ghost" size="sm" className={cn("shrink-0", (m.dietary.length || m.allergies) && "text-pine-700")} onClick={() => setDietOpen(dietOpen === m.key ? null : m.key)}>
                    Prehrana {m.dietary.length + (m.allergies ? 1 : 0) > 0 && `(${m.dietary.length + (m.allergies ? 1 : 0)})`}
                  </Button>
                )}
                {members.length > 1 && (
                  <Button type="button" variant="ghost" size="icon-sm" aria-label="Odstrani osebo" onClick={() => setMembers((ms) => ms.filter((x) => x.key !== m.key))}>
                    <Trash2 />
                  </Button>
                )}
              </div>
              {m.addedBy === "guest" && <p className="ml-6 mt-1 text-xs text-ink-3">Dodal gost sam.</p>}
              {dietOpen === m.key && (
                <div className="ml-6 mt-2.5 flex flex-col gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {DIETARY_OPTIONS.map((d) => {
                      const on = m.dietary.includes(d.value);
                      return (
                        <button
                          key={d.value}
                          type="button"
                          aria-pressed={on}
                          onClick={() => setMembers((ms) => ms.map((x) => (x.key === m.key ? { ...x, dietary: on ? x.dietary.filter((v) => v !== d.value) : [...x.dietary, d.value] } : x)))}
                          className={cn("h-7 rounded-full border px-2.5 text-xs font-medium", on ? "border-pine-600 bg-pine-50 text-pine-800" : "border-line-strong text-ink-2")}
                        >
                          {d.label}
                        </button>
                      );
                    })}
                  </div>
                  <Input value={m.allergies} onChange={(e) => setMembers((ms) => ms.map((x) => (x.key === m.key ? { ...x, allergies: e.target.value } : x)))} placeholder="Alergije" className="h-8 text-[13px]" maxLength={300} />
                </div>
              )}
            </li>
          ))}
        </ul>
        <div className="mt-2 flex gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => setMembers((ms) => [...ms, { key: k(), id: null, name: "", isChild: false, dietary: [], allergies: "", addedBy: "organizer" }])}>
            <UserPlus /> Dodaj osebo
          </Button>
          {settings.allowChildren && (
            <Button type="button" variant="secondary" size="sm" onClick={() => setMembers((ms) => [...ms, { key: k(), id: null, name: "", isChild: true, dietary: [], allergies: "", addedBy: "organizer" }])}>
              <Baby /> Dodaj otroka
            </Button>
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="E-pošta" htmlFor="g-email" optional hint="Za opomnike in obvestila, če je e-pošta nastavljena.">
          <Input id="g-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} maxLength={200} />
        </Field>
        <Field label="Telefon" htmlFor="g-phone" optional>
          <Input id="g-phone" type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} maxLength={40} />
        </Field>
        <Field label="Skupina" htmlFor="g-group" optional>
          <NativeSelect id="g-group" value={groupId} onChange={(e) => setGroupId(e.target.value)}>
            <option value="">Brez skupine</option>
            {groups.map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        {settings.allowPlusOnes ? (
          <Field label="Dodatni spremljevalci" htmlFor="g-extra" hint="Koliko oseb lahko gost doda sam.">
            <Input id="g-extra" type="number" min={0} max={20} value={extra} onChange={(e) => setExtra(e.target.value)} />
          </Field>
        ) : (
          <div />
        )}
      </div>

      <div className="flex flex-col gap-2">
        <span className="text-[13px] font-medium">Status udeležbe</span>
        <Segmented<InvitationStatus>
          value={status}
          onChange={setStatus}
          options={[
            { value: "pending", label: "Brez odgovora" },
            { value: "yes", label: "Prihaja" },
            { value: "maybe", label: "Morda" },
            { value: "no", label: "Ne prihaja" },
          ]}
          className="w-full flex-wrap [&>button]:flex-1"
        />
        <p className="text-xs text-ink-3">Status običajno nastavi gost sam. Ročno ga spremenite, če vam je odgovoril drugače (npr. po telefonu).</p>
      </div>

      <label className="flex cursor-pointer items-center gap-2.5 text-sm">
        <Checkbox checked={isVip} onCheckedChange={(v) => setIsVip(v === true)} />
        <Crown className="size-4 text-clay-500" /> Pomemben gost (VIP)
      </label>

      <div>
        <button type="button" className="flex items-center gap-1 text-[13px] font-medium text-ink-2 hover:text-ink" onClick={() => setMore(!more)}>
          <ChevronDown className={cn("size-4 transition-transform", more && "rotate-180")} /> Več možnosti
        </button>
        {more && (
          <div className="mt-3 grid gap-4">
            <Field label="Naziv vabila" htmlFor="g-label" optional hint="npr. »Družina Novak«. Privzeto se uporabi ime prve osebe.">
              <Input id="g-label" value={label} onChange={(e) => setLabel(e.target.value)} placeholder={primaryName || "Družina Novak"} maxLength={120} />
            </Field>
            <Field label="Zasebna opomba" htmlFor="g-note" optional hint="Vidite jo samo vi.">
              <Textarea id="g-note" value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={2000} />
            </Field>
          </div>
        )}
      </div>

      {error && <div role="alert" className="rounded-md bg-no-soft px-3 py-2 text-sm text-no">{error}</div>}

      <DialogFooter>
        <Button type="submit" loading={pending}>
          {guest ? "Shrani" : (
            <>
              <Plus /> Dodaj gosta
            </>
          )}
        </Button>
      </DialogFooter>
    </form>
  );
}
