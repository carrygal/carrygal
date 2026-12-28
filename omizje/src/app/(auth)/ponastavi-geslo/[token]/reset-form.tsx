"use client";

import { useActionState } from "react";
import { resetPasswordAction } from "@/server/actions/auth";
import { Field, Input } from "@/components/ui/input";
import { FormAlert, SubmitButton, fieldError } from "@/components/form";

export function ResetForm({ token }: { token: string }) {
  const [state, action] = useActionState(resetPasswordAction, null);
  return (
    <form action={action} className="mt-6 flex flex-col gap-4">
      <input type="hidden" name="token" value={token} />
      <FormAlert state={state} />
      <Field label="Novo geslo" htmlFor="password" hint="Vsaj 10 znakov." error={fieldError(state, "password")}>
        <Input id="password" name="password" type="password" autoComplete="new-password" required minLength={10} className="h-10" />
      </Field>
      <Field label="Ponovite geslo" htmlFor="confirm" error={fieldError(state, "confirm")}>
        <Input id="confirm" name="confirm" type="password" autoComplete="new-password" required className="h-10" />
      </Field>
      <SubmitButton size="lg" className="w-full">
        Shrani geslo
      </SubmitButton>
    </form>
  );
}
