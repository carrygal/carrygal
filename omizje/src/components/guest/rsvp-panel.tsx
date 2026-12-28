"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Baby, Check, CircleCheck, CircleHelp, CircleX, Pencil, Plus, Trash2, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input, Textarea, Field } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/controls";
import { Badge } from "@/components/ui/badge";
import { DIETARY_OPTIONS, dietaryLabel } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { openRegisterAction, submitRsvpAction } from "@/server/actions/rsvp";
import type { GuestView } from "@/server/guest";

type Status = "yes" | "no" | "maybe";
type Person = {
  key: string;
  id: string | null;
  name: string;
  isChild: boolean;
  attending: boolean;
  dietary: string[];
  allergies: string;
  editable: boolean;
  isPrimary: boolean;
};

const STATUS_OPTIONS: { value: Status; label: string; icon: typeof CircleCheck; tone: string }[] = [
  { value: "yes", label: "Prihajam", icon: CircleCheck, tone: "data-[on=true]:border-yes data-[on=true]:bg-yes-soft data-[on=true]:text-yes" },
  { value: "maybe", label: "Morda", icon: CircleHelp, tone: "data-[on=true]:border-maybe data-[on=true]:bg-maybe-soft data-[on=true]:text-maybe" },
  { value: "no", label: "Ne morem priti", icon: CircleX, tone: "data-[on=true]:border-no data-[on=true]:bg-no-soft data-[on=true]:text-no" },
];

let keySeq = 0;
const newKey = () => `p${++keySeq}`;

export function RsvpPanel({
  mode,
  token,
  event,
  people: initialPeople,
  currentStatus,
  currentMessage,
  maxExtraAdults,
  lockedReason,
}: {
  mode: "invitation" | "open" | "preview";
  token: string;
  event: GuestView["event"];
  people: GuestView["myPeople"];
  currentStatus: "pending" | Status;
  currentMessage: string | null;
  maxExtraAdults: number;
  lockedReason: string | null;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const answered = currentStatus !== "pending";
  const [editing, setEditing] = useState(!answered);
  const [status, setStatus] = useState<Status | null>(answered ? (currentStatus as Status) : null);
  const [message, setMessage] = useState(currentMessage ?? "");
  const [regName, setRegName] = useState("");
  const [regEmail, setRegEmail] = useState("");
  const [regPhone, setRegPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [people, setPeople] = useState<Person[]>(() => {
    const list = initialPeople.map<Person>((p) => ({
      key: newKey(),
      id: p.id,
      name: p.name,
      isChild: p.isChild,
      attending: p.attending !== false,
      dietary: p.dietary,
      allergies: p.allergies ?? "",
      editable: p.addedBy === "guest",
      isPrimary: p.isPrimary,
    }));
    if (mode === "open" && list.length === 0) {
      list.push({ key: newKey(), id: null, name: "", isChild: false, attending: true, dietary: [], allergies: "", editable: false, isPrimary: true });
    }
    return list;
  });

  const addedAdults = people.filter((p) => p.editable && !p.isChild).length;
  const canAddAdult = event.allowPlusOnes && addedAdults < maxExtraAdults;
  const canAddChild = event.allowChildren && people.filter((p) => p.editable && p.isChild).length < 10;
  const coming = people.filter((p) => p.attending).length;
  const disabled = mode === "preview" || !!lockedReason;

  const displayPeople = useMemo(
    () => people.map((p) => (mode === "open" && p.isPrimary ? { ...p, name: regName || "Vi" } : p)),
    [people, mode, regName],
  );

  function update(key: string, patch: Partial<Person>) {
    setPeople((ps) => ps.map((p) => (p.key === key ? { ...p, ...patch } : p)));
  }

  function submit() {
    setError(null);
    if (!status) return setError("Izberite, ali se boste udeležili.");
    if (mode === "open" && regName.trim().length < 2) return setError("Vpišite svoje ime in priimek.");
    if (status !== "no" && people.some((p) => p.editable && !p.name.trim())) return setError("Vpišite ime vsake dodane osebe ali jo odstranite.");
    if (status === "yes" && coming === 0) return setError("Označite vsaj eno osebo, ki pride.");

    const rsvp = {
      status,
      message,
      people: people.map((p) => ({
        id: p.id,
        name: mode === "open" && p.isPrimary ? regName : p.name,
        isChild: p.isChild,
        attending: status === "no" ? false : p.attending,
        dietary: p.dietary as never[],
        allergies: p.allergies,
      })),
    };
    start(async () => {
      if (mode === "open") {
        const res = await openRegisterAction(token, { name: regName, email: regEmail, phone: regPhone, rsvp });
        if (res?.ok && res.data) {
          router.push(`/v/${res.data.token}?novo=1`);
          return;
        }
        setError(res && !res.ok ? res.error : "Pošiljanje ni uspelo.");
        return;
      }
      const res = await submitRsvpAction(token, rsvp);
      if (res?.ok) {
        setEditing(false);
        if (res.data?.releasedClaims) toast.message("Vaše izbire pri »Kdo kaj prinese« so sproščene za druge goste.");
        router.refresh();
      } else setError(res && !res.ok ? res.error : "Pošiljanje ni uspelo.");
    });
  }

  if (!editing && answered) {
    return <Confirmation status={currentStatus as Status} people={initialPeople} message={currentMessage} onEdit={() => setEditing(true)} lockedReason={lockedReason} preview={mode === "preview"} />;
  }

  return (
    <div className="flex flex-col gap-6">
      {lockedReason && <div className="rounded-lg bg-sunken px-4 py-3 text-sm text-ink-2">{lockedReason}</div>}
      {mode === "preview" && (
        <div className="rounded-lg border border-dashed border-line-strong px-4 py-3 text-sm text-ink-2">
          To je predogled, kot ga vidijo gostje. Odgovori so tukaj onemogočeni.
        </div>
      )}

      {mode === "open" && (
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Vaše ime in priimek" htmlFor="reg-name" className="sm:col-span-2">
            <Input id="reg-name" value={regName} onChange={(e) => setRegName(e.target.value)} autoComplete="name" className="h-11 text-[15px]" disabled={disabled} maxLength={120} />
          </Field>
          <Field label="E-pošta" htmlFor="reg-email" optional hint="Za obvestila o morebitnih spremembah.">
            <Input id="reg-email" type="email" value={regEmail} onChange={(e) => setRegEmail(e.target.value)} autoComplete="email" disabled={disabled} />
          </Field>
          <Field label="Telefon" htmlFor="reg-phone" optional>
            <Input id="reg-phone" type="tel" value={regPhone} onChange={(e) => setRegPhone(e.target.value)} autoComplete="tel" disabled={disabled} />
          </Field>
        </div>
      )}

      <div>
        <div className="mb-3 text-[15px] font-semibold">Se boste udeležili?</div>
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Udeležba">
          {STATUS_OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={status === o.value}
              data-on={status === o.value}
              disabled={disabled}
              onClick={() => setStatus(o.value)}
              className={cn(
                "flex flex-col items-center justify-center gap-1.5 rounded-lg border border-line-strong bg-surface px-2 py-4 text-sm font-semibold text-ink-2 transition-all hover:border-ink-3 disabled:opacity-60 sm:flex-row sm:py-3.5",
                o.tone,
              )}
            >
              <o.icon className="size-5" />
              <span className="text-center leading-tight">{o.label}</span>
            </button>
          ))}
        </div>
      </div>

      {status && status !== "no" && (
        <div className="animate-fade-up">
          <div className="mb-3 flex items-baseline justify-between">
            <div className="text-[15px] font-semibold">Kdo pride?</div>
            <div className="text-[13px] text-ink-3 tabular">Skupaj: {coming}</div>
          </div>
          <ul className="flex flex-col gap-2">
            {displayPeople.map((p) => (
              <PersonRow
                key={p.key}
                person={p}
                collectDietary={event.collectDietary}
                disabled={disabled}
                onChange={(patch) => update(p.key, patch)}
                onRemove={() => setPeople((ps) => ps.filter((x) => x.key !== p.key))}
              />
            ))}
          </ul>
          {(canAddAdult || canAddChild) && !disabled && (
            <div className="mt-3 flex flex-wrap gap-2">
              {canAddAdult && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setPeople((ps) => [...ps, { key: newKey(), id: null, name: "", isChild: false, attending: true, dietary: [], allergies: "", editable: true, isPrimary: false }])}
                >
                  <UserPlus /> Dodaj spremljevalca
                  <span className="text-ink-3">({maxExtraAdults - addedAdults})</span>
                </Button>
              )}
              {canAddChild && (
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={() => setPeople((ps) => [...ps, { key: newKey(), id: null, name: "", isChild: true, attending: true, dietary: [], allergies: "", editable: true, isPrimary: false }])}
                >
                  <Baby /> Dodaj otroka
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      {status && (
        <Field label="Sporočilo organizatorju" htmlFor="rsvp-message" optional>
          <Textarea
            id="rsvp-message"
            value={message}
            onChange={(e) => setMessage(e.target.value)}
            rows={2}
            maxLength={1000}
            disabled={disabled}
            placeholder={status === "no" ? "npr. Žal sem tisti dan na poti …" : "npr. Prišla bova malo kasneje."}
          />
        </Field>
      )}

      {error && (
        <div role="alert" className="rounded-md bg-no-soft px-3 py-2.5 text-sm text-no">
          {error}
        </div>
      )}

      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
        {answered ? (
          <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
            Prekliči
          </Button>
        ) : (
          <span />
        )}
        <Button type="button" size="xl" onClick={submit} loading={pending} disabled={disabled || !status} className="sm:min-w-52">
          {answered ? "Shrani spremembe" : "Pošlji odgovor"}
        </Button>
      </div>
    </div>
  );
}

function PersonRow({
  person,
  collectDietary,
  disabled,
  onChange,
  onRemove,
}: {
  person: Person;
  collectDietary: boolean;
  disabled: boolean;
  onChange: (patch: Partial<Person>) => void;
  onRemove: () => void;
}) {
  const [open, setOpen] = useState(person.dietary.length > 0 || !!person.allergies);
  return (
    <li className={cn("rounded-lg border border-line bg-surface p-3 transition-opacity", !person.attending && "opacity-60")}>
      <div className="flex items-center gap-3">
        <Checkbox
          checked={person.attending}
          onCheckedChange={(v) => onChange({ attending: v === true })}
          disabled={disabled}
          aria-label={`${person.name || "Oseba"} pride`}
        />
        {person.editable ? (
          <Input
            value={person.name}
            onChange={(e) => onChange({ name: e.target.value })}
            placeholder={person.isChild ? "Ime otroka" : "Ime in priimek spremljevalca"}
            disabled={disabled}
            maxLength={120}
            className="h-9 flex-1"
            aria-label="Ime"
          />
        ) : (
          <span className="flex-1 text-[15px] font-medium">{person.name}</span>
        )}
        {person.isChild && <Badge tone="clay">otrok</Badge>}
        {person.editable && !disabled && (
          <Button type="button" variant="ghost" size="icon-sm" onClick={onRemove} aria-label="Odstrani osebo">
            <Trash2 />
          </Button>
        )}
      </div>
      {collectDietary && person.attending && (
        <div className="mt-2 pl-[30px]">
          {!open ? (
            <button type="button" className="text-[13px] font-medium text-pine-700 hover:underline disabled:opacity-50" onClick={() => setOpen(true)} disabled={disabled}>
              <Plus className="mr-1 inline size-3.5" />
              Prehranske posebnosti ali alergije
            </button>
          ) : (
            <div className="flex flex-col gap-2.5">
              <div className="flex flex-wrap gap-1.5">
                {DIETARY_OPTIONS.map((d) => {
                  const on = person.dietary.includes(d.value);
                  return (
                    <button
                      key={d.value}
                      type="button"
                      disabled={disabled}
                      aria-pressed={on}
                      onClick={() => onChange({ dietary: on ? person.dietary.filter((x) => x !== d.value) : [...person.dietary, d.value] })}
                      className={cn(
                        "inline-flex h-7 items-center gap-1 rounded-full border px-2.5 text-xs font-medium transition-colors",
                        on ? "border-pine-600 bg-pine-50 text-pine-800" : "border-line-strong text-ink-2 hover:border-ink-3",
                      )}
                    >
                      {on && <Check className="size-3" />}
                      {d.label}
                    </button>
                  );
                })}
              </div>
              <Input
                value={person.allergies}
                onChange={(e) => onChange({ allergies: e.target.value })}
                placeholder="Alergije, npr. oreščki, školjke"
                maxLength={300}
                disabled={disabled}
                className="h-8 text-[13px]"
                aria-label="Alergije"
              />
            </div>
          )}
        </div>
      )}
    </li>
  );
}

function Confirmation({
  status,
  people,
  message,
  onEdit,
  lockedReason,
  preview,
}: {
  status: Status;
  people: GuestView["myPeople"];
  message: string | null;
  onEdit: () => void;
  lockedReason: string | null;
  preview: boolean;
}) {
  const coming = people.filter((p) => p.attending !== false);
  const meta = {
    yes: { title: "Hvala, se vidimo!", text: "Vaša udeležba je potrjena.", icon: CircleCheck, cls: "bg-yes-soft text-yes" },
    maybe: { title: "Hvala za odgovor", text: "Označili ste, da morda pridete. Ko boste vedeli, odgovor posodobite.", icon: CircleHelp, cls: "bg-maybe-soft text-maybe" },
    no: { title: "Škoda, da vas ne bo", text: "Organizator je obveščen, da se dogodka ne boste udeležili.", icon: CircleX, cls: "bg-no-soft text-no" },
  }[status];
  return (
    <div className="animate-fade-up">
      <div className="flex items-start gap-4">
        <div className={cn("flex size-12 shrink-0 items-center justify-center rounded-full", meta.cls)}>
          <meta.icon className="size-6" />
        </div>
        <div className="min-w-0">
          <div className="font-display text-2xl font-medium">{meta.title}</div>
          <p className="mt-1 text-[15px] text-ink-2">{meta.text}</p>
        </div>
      </div>
      {status !== "no" && coming.length > 0 && (
        <ul className="mt-5 divide-y divide-line rounded-lg border border-line">
          {coming.map((p) => (
            <li key={p.id} className="flex flex-wrap items-center gap-2 px-4 py-2.5 text-sm">
              <span className="font-medium">{p.name}</span>
              {p.isChild && <Badge tone="clay">otrok</Badge>}
              {p.dietary.map((d) => (
                <Badge key={d} tone="pine">{dietaryLabel(d)}</Badge>
              ))}
              {p.allergies && <span className="text-xs text-ink-3">Alergije: {p.allergies}</span>}
            </li>
          ))}
        </ul>
      )}
      {message && <p className="mt-4 rounded-lg bg-canvas px-4 py-3 text-sm italic text-ink-2">»{message}«</p>}
      {!lockedReason && !preview && (
        <Button variant="secondary" className="mt-5" onClick={onEdit}>
          <Pencil /> Spremeni odgovor
        </Button>
      )}
      {lockedReason && <p className="mt-4 text-[13px] text-ink-3">{lockedReason}</p>}
    </div>
  );
}
