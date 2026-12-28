"use client";

import { useActionState, useState, useTransition } from "react";
import { Ban, Copy, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { Checkbox, Segmented, SwitchField } from "@/components/ui/controls";
import { ConfirmDialog, Dialog, DialogContent, DialogFooter, DialogTrigger } from "@/components/ui/dialog";
import { FormAlert, SubmitButton, fieldError } from "@/components/form";
import { deleteEventAction, duplicateEventAction, setCancelledAction, updateVisibilityAction } from "@/server/actions/events";

type Visibility = {
  guestListVisibility: "hidden" | "count" | "names";
  showContributions: boolean;
  showClaimerNames: boolean;
  seatingVisibility: "hidden" | "own" | "full";
  showGallery: boolean;
  guestsCanUpload: boolean;
};

export function VisibilityForm({ eventId, defaults }: { eventId: string; defaults: Visibility }) {
  const [state, action] = useActionState(updateVisibilityAction.bind(null, eventId), null);
  const [list, setList] = useState(defaults.guestListVisibility);
  const [seating, setSeating] = useState(defaults.seatingVisibility);
  const [contrib, setContrib] = useState(defaults.showContributions);
  const [gallery, setGallery] = useState(defaults.showGallery);
  return (
    <form action={action}>
      <Card>
        <CardHeader title="Kaj vidijo gostje" description="Zasebni podatki (kontakti, opombe, prehrana drugih) gostom niso nikoli prikazani." />
        <CardBody className="flex flex-col divide-y divide-line py-1">
          <div className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-sm font-medium">Seznam gostov</div>
              <div className="mt-0.5 text-[13px] text-ink-2">Ali gostje vidijo, kdo še pride.</div>
            </div>
            <Segmented
              name="guestListVisibility"
              value={list}
              onChange={setList}
              options={[
                { value: "hidden", label: "Skrito" },
                { value: "count", label: "Samo število" },
                { value: "names", label: "Imena" },
              ]}
            />
          </div>
          <SwitchField name="showContributions" label="»Kdo kaj prinese«" description="Gostje vidijo seznam in lahko izberejo, kaj prinesejo." checked={contrib} onCheckedChange={setContrib} />
          {contrib && <SwitchField name="showClaimerNames" label="Prikaži, kdo kaj prinese" description="Ob postavkah so imena gostov, ki so jih izbrali." defaultChecked={defaults.showClaimerNames} />}
          {!contrib && <input type="hidden" name="showClaimerNames" value={defaults.showClaimerNames ? "on" : "off"} />}
          <div className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-sm font-medium">Sedežni red</div>
              <div className="mt-0.5 text-[13px] text-ink-2">Objavite, ko je razporeditev pripravljena.</div>
            </div>
            <Segmented
              name="seatingVisibility"
              value={seating}
              onChange={setSeating}
              options={[
                { value: "hidden", label: "Skrit" },
                { value: "own", label: "Svoj sedež" },
                { value: "full", label: "Celoten" },
              ]}
            />
          </div>
          <SwitchField name="showGallery" label="Galerija" description="Gostje vidijo fotografije dogodka." checked={gallery} onCheckedChange={setGallery} />
          {gallery ? (
            <SwitchField name="guestsCanUpload" label="Gostje lahko dodajo fotografije" defaultChecked={defaults.guestsCanUpload} />
          ) : (
            <input type="hidden" name="guestsCanUpload" value={defaults.guestsCanUpload ? "on" : "off"} />
          )}
        </CardBody>
        <div className="flex flex-col gap-3 border-t border-line px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          <FormAlert state={state} className="py-1.5" />
          <SubmitButton className="sm:ml-auto">Shrani vidnost</SubmitButton>
        </div>
      </Card>
    </form>
  );
}

export function DuplicateDialog({ eventId, title }: { eventId: string; title: string }) {
  const [state, action] = useActionState(duplicateEventAction.bind(null, eventId), null);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <Copy /> Podvoji dogodek
        </Button>
      </DialogTrigger>
      <DialogContent title="Podvoji dogodek" description="Ustvarite nov dogodek z enakimi nastavitvami, npr. za vsakoletno praznovanje.">
        <form action={action} className="flex flex-col gap-4">
          <FormAlert state={state} />
          <Field label="Naziv" htmlFor="dup-title" error={fieldError(state, "title")}>
            <Input id="dup-title" name="title" defaultValue={`${title} (kopija)`} maxLength={120} required />
          </Field>
          <Field label="Datum" htmlFor="dup-date" error={fieldError(state, "date")}>
            <Input id="dup-date" name="date" type="date" required />
          </Field>
          <fieldset className="flex flex-col gap-2.5">
            <legend className="mb-2 text-[13px] font-medium">Kopiraj tudi</legend>
            {[
              { name: "guests", label: "Seznam gostov in skupine", hint: "Gostje dobijo nove povezave, odgovori se ne kopirajo." },
              { name: "contributions", label: "Postavke »Kdo kaj prinese«", hint: "Brez izbir gostov." },
              { name: "seating", label: "Sedežni red (prostor in mize)", hint: "Razporeditev gostov se ne kopira." },
              { name: "budget", label: "Proračun in stroški", hint: "Stroški bodo označeni kot neplačani." },
            ].map((o) => (
              <label key={o.name} className="flex cursor-pointer items-start gap-2.5">
                <Checkbox name={o.name} value="on" defaultChecked={o.name !== "budget"} className="mt-0.5" />
                <span>
                  <span className="block text-sm">{o.label}</span>
                  <span className="block text-xs text-ink-3">{o.hint}</span>
                </span>
              </label>
            ))}
          </fieldset>
          <DialogFooter>
            <SubmitButton>Ustvari kopijo</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function CancelEventButton({ eventId, cancelled }: { eventId: string; cancelled: boolean }) {
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const run = (v: boolean) =>
    start(async () => {
      const r = await setCancelledAction(eventId, v);
      setOpen(false);
      if (r?.ok) toast.success(r.message ?? "Shranjeno.");
      else if (r) toast.error(r.error);
    });
  if (cancelled)
    return (
      <Button variant="secondary" loading={pending} onClick={() => run(false)}>
        <RotateCcw /> Obnovi dogodek
      </Button>
    );
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button variant="secondary">
          <Ban /> Odpovej dogodek
        </Button>
      }
      title="Odpovem dogodek?"
      description="Gostje bodo na vabilu videli, da je dogodek odpovedan, in ne bodo mogli več odgovarjati. Podatki ostanejo shranjeni, dogodek lahko kadar koli obnovite. Če želite goste obvestiti s sporočilom, objavite tudi obvestilo."
      confirmLabel="Odpovej"
      destructive
      loading={pending}
      onConfirm={() => run(true)}
    />
  );
}

export function DeleteEventDialog({ eventId, title }: { eventId: string; title: string }) {
  const [state, action] = useActionState(deleteEventAction.bind(null, eventId), null);
  const [value, setValue] = useState("");
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="danger-ghost">
          <Trash2 /> Izbriši dogodek
        </Button>
      </DialogTrigger>
      <DialogContent title="Trajno izbriši dogodek" description="Izbrisani bodo vsi gostje, odgovori, prispevki, sedežni red, stroški in fotografije. Vse povezave prenehajo delovati. Tega ni mogoče razveljaviti.">
        <form action={action} className="flex flex-col gap-4">
          <FormAlert state={state} />
          <Field label={<>Za potrditev vpišite naziv: <span className="font-semibold">{title}</span></>} htmlFor="confirm" error={fieldError(state, "confirm")}>
            <Input id="confirm" name="confirm" value={value} onChange={(e) => setValue(e.target.value)} autoComplete="off" />
          </Field>
          <DialogFooter>
            <SubmitButton variant="danger" disabled={value.trim() !== title.trim()}>
              Trajno izbriši
            </SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
