"use client";

import Link from "next/link";
import { useActionState } from "react";
import { loginAction } from "@/server/actions/auth";
import { Field, Input } from "@/components/ui/input";
import { FormAlert, SubmitButton } from "@/components/form";

export function LoginForm({ next }: { next: string }) {
  const [state, action] = useActionState(loginAction, null);
  return (
    <form action={action} className="mt-8 flex flex-col gap-4">
      <input type="hidden" name="next" value={next} />
      <FormAlert state={state} />
      <Field label="E-poštni naslov" htmlFor="email">
        <Input id="email" name="email" type="email" autoComplete="email" required autoFocus className="h-10" />
      </Field>
      <Field
        label={
          <span className="flex w-full items-baseline justify-between">
            Geslo
            <Link href="/pozabljeno-geslo" className="text-xs font-normal text-ink-2 hover:text-ink">
              Ste pozabili geslo?
            </Link>
          </span>
        }
        htmlFor="password"
      >
        <Input id="password" name="password" type="password" autoComplete="current-password" required className="h-10" />
      </Field>
      <SubmitButton size="lg" className="mt-2 w-full">
        Prijava
      </SubmitButton>
    </form>
  );
}
