"use client";

import { useActionState, useTransition } from "react";
import { toast } from "sonner";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/input";
import { SwitchField } from "@/components/ui/controls";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogTrigger } from "@/components/ui/dialog";
import { FormAlert, SubmitButton, fieldError } from "@/components/form";
import { changePasswordAction, deleteAccountAction, logoutOtherSessionsAction, updateProfileAction } from "@/server/actions/auth";

export function ProfileForm({
  defaults,
  emailEnabled,
}: {
  defaults: { name: string; email: string; phone: string; emailOnRsvp: boolean };
  emailEnabled: boolean;
}) {
  const [state, action] = useActionState(updateProfileAction, null);
  return (
    <form action={action}>
      <Card>
        <CardHeader title="Profil" description="Ime in kontakt se privzeto uporabita kot podatki organizatorja na novih dogodkih." />
        <CardBody className="flex flex-col gap-4">
          <FormAlert state={state} />
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Ime in priimek" htmlFor="name" error={fieldError(state, "name")}>
              <Input id="name" name="name" defaultValue={defaults.name} autoComplete="name" required maxLength={120} />
            </Field>
            <Field label="Telefon" htmlFor="phone" optional error={fieldError(state, "phone")}>
              <Input id="phone" name="phone" type="tel" defaultValue={defaults.phone} autoComplete="tel" />
            </Field>
          </div>
          <Field label="E-pošta" htmlFor="email" hint="Uporablja se za prijavo." error={fieldError(state, "email")}>
            <Input id="email" name="email" type="email" defaultValue={defaults.email} autoComplete="email" required />
          </Field>
          <div className="border-t border-line">
            <SwitchField
              name="emailOnRsvp"
              defaultChecked={defaults.emailOnRsvp}
              label="E-pošta ob novem odgovoru gosta"
              description={
                emailEnabled
                  ? "Ko gost potrdi ali odpove udeležbo, prejmete kratko sporočilo."
                  : "Pošiljanje e-pošte na tem strežniku ni nastavljeno, zato sporočil ne bo. Odgovore vidite sproti v aplikaciji."
              }
            />
          </div>
        </CardBody>
        <div className="flex justify-end border-t border-line px-5 py-3.5">
          <SubmitButton>Shrani profil</SubmitButton>
        </div>
      </Card>
    </form>
  );
}

export function PasswordForm() {
  const [state, action] = useActionState(changePasswordAction, null);
  return (
    <form action={action}>
      <Card>
        <CardHeader title="Geslo" />
        <CardBody className="flex flex-col gap-4">
          <FormAlert state={state} />
          <Field label="Trenutno geslo" htmlFor="current" error={fieldError(state, "current")}>
            <Input id="current" name="current" type="password" autoComplete="current-password" required />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Novo geslo" htmlFor="password" hint="Vsaj 10 znakov." error={fieldError(state, "password")}>
              <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={10} />
            </Field>
            <Field label="Ponovite novo geslo" htmlFor="confirm" error={fieldError(state, "confirm")}>
              <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required />
            </Field>
          </div>
        </CardBody>
        <div className="flex justify-end border-t border-line px-5 py-3.5">
          <SubmitButton variant="secondary">Spremeni geslo</SubmitButton>
        </div>
      </Card>
    </form>
  );
}

export function SessionsCard({ others }: { others: number }) {
  const [pending, start] = useTransition();
  return (
    <Card>
      <CardHeader title="Naprave" />
      <CardBody className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-sm text-ink-2">
          {others === 0
            ? "Prijavljeni ste samo na tej napravi."
            : `Poleg te naprave ste prijavljeni še na ${others} ${others === 1 ? "drugi napravi" : "drugih napravah"}.`}
        </p>
        <Button
          variant="secondary"
          disabled={others === 0}
          loading={pending}
          onClick={() =>
            start(async () => {
              const r = await logoutOtherSessionsAction();
              if (r?.ok) toast.success(r.message);
              else if (r) toast.error(r.error);
            })
          }
        >
          Odjavi druge naprave
        </Button>
      </CardBody>
    </Card>
  );
}

export function DeleteAccount() {
  const [state, action] = useActionState(deleteAccountAction, null);
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="danger-ghost">Izbriši račun</Button>
      </DialogTrigger>
      <DialogContent
        title="Izbriši račun"
        description="Trajno bodo izbrisani vaš račun, vsi dogodki, gostje, odgovori, sedežni redi in fotografije. Povezave za goste prenehajo delovati."
      >
        <form action={action} className="flex flex-col gap-4">
          <FormAlert state={state} />
          <Field label="Za potrditev vpišite geslo" htmlFor="del-password" error={fieldError(state, "password")}>
            <Input id="del-password" name="password" type="password" autoComplete="current-password" required />
          </Field>
          <DialogFooter>
            <SubmitButton variant="danger">Trajno izbriši račun</SubmitButton>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
