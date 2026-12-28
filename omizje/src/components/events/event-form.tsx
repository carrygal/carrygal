"use client";

import { useActionState, useState } from "react";
import { EVENT_TYPES } from "@/lib/constants";
import type { ActionState } from "@/lib/action";
import type { EventType } from "@/lib/db/schema";
import { Field, Input, Textarea } from "@/components/ui/input";
import { SwitchField } from "@/components/ui/controls";
import { FormAlert, SubmitButton, fieldError } from "@/components/form";
import { EventTypeIcon } from "@/components/event-type-icon";
import { ImageUpload } from "@/components/image-upload";
import { cn } from "@/lib/utils";

export type EventFormDefaults = {
  title: string;
  type: EventType;
  customTypeLabel: string;
  date: string;
  startTime: string;
  endTime: string;
  locationName: string;
  address: string;
  description: string;
  organizerName: string;
  organizerPhone: string;
  organizerEmail: string;
  rsvpDeadline: string;
  capacity: string;
  allowPlusOnes: boolean;
  defaultPlusOnes: number;
  allowChildren: boolean;
  collectDietary: boolean;
  openRegistration: boolean;
  coverMediaId: string | null;
};

function Section({ title, description, children }: { title: string; description?: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-x-10 gap-y-4 border-t border-line py-8 first-of-type:border-t-0 first-of-type:pt-0 md:grid-cols-[220px_minmax(0,1fr)]">
      <div>
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {description && <p className="mt-1 text-[13px] leading-relaxed text-ink-2">{description}</p>}
      </div>
      <div className="flex min-w-0 flex-col gap-4">{children}</div>
    </section>
  );
}

export function EventForm({
  action,
  defaults,
  submitLabel,
  eventId,
}: {
  action: (prev: ActionState, fd: FormData) => Promise<ActionState>;
  defaults: EventFormDefaults;
  submitLabel: string;
  eventId?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  const [type, setType] = useState<EventType>(defaults.type);
  const [plusOnes, setPlusOnes] = useState(defaults.allowPlusOnes);
  const err = (n: string) => fieldError(state, n);

  return (
    <form action={formAction} className="flex flex-col" noValidate>
      <FormAlert state={state} className="mb-6" />

      <Section title="Osnovni podatki" description="Naziv in vrsta dogodka sta prva stvar, ki jo vidijo povabljeni.">
        <Field label="Naziv dogodka" htmlFor="title" error={err("title")}>
          <Input id="title" name="title" defaultValue={defaults.title} placeholder="npr. Anin 30. rojstni dan" required maxLength={120} className="h-10 text-[15px]" />
        </Field>
        <div className="flex flex-col gap-1.5">
          <span className="text-[13px] font-medium">Vrsta dogodka</span>
          <input type="hidden" name="type" value={type} />
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {EVENT_TYPES.map((t) => (
              <button
                key={t.value}
                type="button"
                onClick={() => setType(t.value)}
                aria-pressed={type === t.value}
                className={cn(
                  "flex items-center gap-2.5 rounded-md border px-3 py-2.5 text-left text-[13px] font-medium transition-colors",
                  type === t.value ? "border-pine-600 bg-pine-50 text-pine-800 ring-1 ring-pine-600" : "border-line bg-surface text-ink-2 hover:border-line-strong hover:text-ink",
                )}
              >
                <EventTypeIcon type={t.value} className={cn("size-4", type === t.value ? "text-pine-600" : "text-ink-3")} />
                {t.label}
              </button>
            ))}
          </div>
        </div>
        {type === "custom" && (
          <Field label="Poimenujte vrsto dogodka" htmlFor="customTypeLabel" error={err("customTypeLabel")} optional>
            <Input id="customTypeLabel" name="customTypeLabel" defaultValue={defaults.customTypeLabel} placeholder="npr. Obletnica mature" maxLength={60} />
          </Field>
        )}
        <Field label="Opis" htmlFor="description" error={err("description")} optional hint="Kaj gostje lahko pričakujejo, oblačila, parkiranje …">
          <Textarea id="description" name="description" defaultValue={defaults.description} rows={4} maxLength={5000} />
        </Field>
        <Field label="Naslovna slika" optional>
          <ImageUpload name="coverMediaId" kind="cover" defaultMediaId={defaults.coverMediaId} eventId={eventId} hint="JPG, PNG ali HEIC, največ 12 MB" />
        </Field>
      </Section>

      <Section title="Kdaj in kje">
        <div className="grid gap-4 sm:grid-cols-3">
          <Field label="Datum" htmlFor="date" error={err("date")}>
            <Input id="date" name="date" type="date" defaultValue={defaults.date} required />
          </Field>
          <Field label="Začetek" htmlFor="startTime" error={err("startTime")} optional>
            <Input id="startTime" name="startTime" type="time" defaultValue={defaults.startTime} />
          </Field>
          <Field label="Konec" htmlFor="endTime" error={err("endTime")} optional>
            <Input id="endTime" name="endTime" type="time" defaultValue={defaults.endTime} />
          </Field>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Kraj" htmlFor="locationName" error={err("locationName")} optional>
            <Input id="locationName" name="locationName" defaultValue={defaults.locationName} placeholder="npr. Gostilna Pri Lipi" maxLength={160} />
          </Field>
          <Field label="Naslov" htmlFor="address" error={err("address")} optional>
            <Input id="address" name="address" defaultValue={defaults.address} placeholder="Ulica, kraj" maxLength={240} />
          </Field>
        </div>
      </Section>

      <Section title="Organizator" description="Gostje vidijo te podatke, da vas lahko pokličejo ali vam pišejo.">
        <Field label="Ime organizatorja" htmlFor="organizerName" error={err("organizerName")}>
          <Input id="organizerName" name="organizerName" defaultValue={defaults.organizerName} required maxLength={120} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Telefon" htmlFor="organizerPhone" error={err("organizerPhone")} optional>
            <Input id="organizerPhone" name="organizerPhone" type="tel" defaultValue={defaults.organizerPhone} maxLength={40} />
          </Field>
          <Field label="E-pošta" htmlFor="organizerEmail" error={err("organizerEmail")} optional>
            <Input id="organizerEmail" name="organizerEmail" type="email" defaultValue={defaults.organizerEmail} maxLength={200} />
          </Field>
        </div>
      </Section>

      <Section title="Potrjevanje udeležbe" description="Kako in do kdaj se gostje odzovejo na vabilo.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Rok za odgovor" htmlFor="rsvpDeadline" error={err("rsvpDeadline")} optional hint="Po roku gostje odgovora ne morejo več spreminjati.">
            <Input id="rsvpDeadline" name="rsvpDeadline" type="date" defaultValue={defaults.rsvpDeadline} />
          </Field>
          <Field label="Največje število gostov" htmlFor="capacity" error={err("capacity")} optional hint="Ko je zapolnjeno, novih potrditev ni mogoče oddati.">
            <Input id="capacity" name="capacity" type="number" min={1} max={10000} inputMode="numeric" defaultValue={defaults.capacity} />
          </Field>
        </div>
        <div className="divide-y divide-line rounded-lg border border-line bg-surface px-4">
          <SwitchField
            name="allowPlusOnes"
            label="Gostje lahko pripeljejo spremljevalce"
            description="Privzeto število dodatnih oseb lahko pri posameznem vabilu spremenite."
            defaultChecked={defaults.allowPlusOnes}
            onCheckedChange={setPlusOnes}
          />
          {plusOnes && (
            <div className="flex items-center justify-between gap-4 py-3">
              <label htmlFor="defaultPlusOnes" className="text-sm text-ink-2">
                Privzeto dodatnih oseb na vabilo
              </label>
              <Input id="defaultPlusOnes" name="defaultPlusOnes" type="number" min={0} max={10} defaultValue={defaults.defaultPlusOnes} className="w-20 text-center" />
            </div>
          )}
          {!plusOnes && <input type="hidden" name="defaultPlusOnes" value={defaults.defaultPlusOnes} />}
          <SwitchField name="allowChildren" label="Gostje lahko prijavijo otroke" defaultChecked={defaults.allowChildren} />
          <SwitchField name="collectDietary" label="Zbiraj prehranske posebnosti in alergije" defaultChecked={defaults.collectDietary} />
          <SwitchField
            name="openRegistration"
            label="Odprta prijava s skupno povezavo"
            description="Kdorkoli s skupno povezavo se lahko prijavi sam – primerno za skupine v klepetu. Osebna vabila delujejo vedno."
            defaultChecked={defaults.openRegistration}
          />
        </div>
      </Section>

      <div className="sticky bottom-0 -mx-4 mt-2 flex justify-end gap-2 border-t border-line bg-canvas/90 px-4 py-3 backdrop-blur-md sm:-mx-8 sm:px-8">
        <SubmitButton size="lg">{submitLabel}</SubmitButton>
      </div>
    </form>
  );
}
