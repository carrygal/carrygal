"use client";

import { useActionState } from "react";
import { requestPasswordResetAction } from "@/server/actions/auth";
import { Field, Input } from "@/components/ui/input";
import { FormAlert, SubmitButton } from "@/components/form";

export function ForgotForm() {
  const [state, action] = useActionState(requestPasswordResetAction, null);
  if (state?.ok) return <FormAlert state={state} className="mt-6" />;
  return (
    <form action={action} className="mt-6 flex flex-col gap-4">
      <FormAlert state={state} />
      <Field label="E-poštni naslov" htmlFor="email">
        <Input id="email" name="email" type="email" required autoComplete="email" className="h-10" />
      </Field>
      <SubmitButton size="lg" className="w-full">
        Pošlji povezavo
      </SubmitButton>
    </form>
  );
}
