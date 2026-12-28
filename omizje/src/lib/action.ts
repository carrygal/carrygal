import { z } from "zod";

z.config(z.locales.sl());

export type FailState = { ok: false; error: string; fieldErrors?: Record<string, string[] | undefined> };
export type OkState<T> = { ok: true; message?: string; data?: T };
export type ActionState<T = unknown> = OkState<T> | FailState | null;

export function fail(error: string, fieldErrors?: Record<string, string[] | undefined>): FailState {
  return { ok: false, error, fieldErrors };
}

export function zodFail(error: z.ZodError): FailState {
  const flat = z.flattenError(error);
  return { ok: false, error: flat.formErrors[0] ?? "Preverite označena polja.", fieldErrors: flat.fieldErrors as Record<string, string[]> };
}

export function fdString(fd: FormData, name: string) {
  const v = fd.get(name);
  return typeof v === "string" ? v : "";
}

export function fdBool(fd: FormData, name: string) {
  const v = fd.get(name);
  return v === "on" || v === "true" || v === "1";
}

export function fdAll(fd: FormData, name: string) {
  return fd.getAll(name).filter((v): v is string => typeof v === "string");
}
