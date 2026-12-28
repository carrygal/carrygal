"use client";

import * as React from "react";
import { useFormStatus } from "react-dom";
import { AlertCircle, CheckCircle2 } from "lucide-react";
import { Button, type ButtonProps } from "@/components/ui/button";
import type { ActionState } from "@/lib/action";
import { cn } from "@/lib/utils";

export function SubmitButton({ children, ...props }: ButtonProps) {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" loading={pending} {...props}>
      {children}
    </Button>
  );
}

export function FormAlert({ state, className, showSuccess = true }: { state: ActionState; className?: string; showSuccess?: boolean }) {
  if (!state) return null;
  if (state.ok && (!showSuccess || !state.message)) return null;
  const ok = state.ok;
  return (
    <div
      role={ok ? "status" : "alert"}
      className={cn(
        "flex items-start gap-2.5 rounded-md border px-3 py-2.5 text-sm",
        ok ? "border-yes/20 bg-yes-soft text-yes" : "border-no/20 bg-no-soft text-no",
        className,
      )}
    >
      {ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : <AlertCircle className="mt-0.5 size-4 shrink-0" />}
      <span className="leading-relaxed">{ok ? state.message : state.error}</span>
    </div>
  );
}

export function fieldError(state: ActionState, name: string) {
  if (!state || state.ok) return undefined;
  return state.fieldErrors?.[name]?.[0];
}
