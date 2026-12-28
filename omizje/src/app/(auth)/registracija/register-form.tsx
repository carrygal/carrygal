"use client";

import { useActionState } from "react";
import { registerAction } from "@/server/actions/auth";
import { Field, Input } from "@/components/ui/input";
import { FormAlert, SubmitButton, fieldError } from "@/components/form";

export function RegisterForm() {
  const [state, action] = useActionState(registerAction, null);
  return (
    <form action={action} className="mt-8 flex flex-col gap-4">
      <FormAlert state={state} />
      <Field label="Ime in priimek" htmlFor="name" error={fieldError(state, "name")}>
        <Input id="name" name="name" autoComplete="name" required minLength={2} className="h-10" autoFocus />
      </Field>
      <Field label="E-poštni naslov" htmlFor="email" error={fieldError(state, "email")}>
        <Input id="email" name="email" type="email" autoComplete="email" required className="h-10" />
      </Field>
      <Field label="Geslo" htmlFor="password" hint="Vsaj 10 znakov. Priporočamo daljšo frazo." error={fieldError(state, "password")}>
        <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={10} className="h-10" />
      </Field>
      <SubmitButton size="lg" className="mt-2 w-full">
        Ustvari račun
      </SubmitButton>
    </form>
  );
}
