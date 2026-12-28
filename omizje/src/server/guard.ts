import "server-only";
import { unstable_rethrow } from "next/navigation";
import { fail, type ActionState } from "@/lib/action";
import { AccessError } from "./access";

export class UserError extends Error {}

/** Runs a server action body, mapping expected failures to friendly messages. */
export async function guarded<T>(fn: () => Promise<ActionState<T>>): Promise<ActionState<T>> {
  try {
    return await fn();
  } catch (err) {
    unstable_rethrow(err);
    if (err instanceof AccessError || err instanceof UserError) return fail(err.message);
    console.error("[action]", err);
    return fail("Prišlo je do nepričakovane napake. Poskusite znova.");
  }
}
