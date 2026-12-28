"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { fail, zodFail, type ActionState } from "@/lib/action";
import { expenseSchema } from "@/lib/validation";
import { parseMoneyToCents } from "@/lib/format";
import { publish } from "@/lib/realtime";
import { assertOwnedEvent } from "@/server/access";
import { guarded } from "@/server/guard";

export type ExpenseInput = z.input<typeof expenseSchema>;
const MAX_CENTS = 100_000_000_00; // 100 million

function revalidate(eventId: string) {
  revalidatePath(`/dogodki/${eventId}`, "layout");
}

function readExpense(input: ExpenseInput) {
  const parsed = expenseSchema.safeParse(input);
  if (!parsed.success) return { error: zodFail(parsed.error) } as const;
  const cents = parseMoneyToCents(parsed.data.amount);
  if (cents === null || cents > MAX_CENTS) return { error: fail("Vnesite veljaven znesek, npr. 45,90.", { amount: ["Neveljaven znesek."] }) } as const;
  const { amount: _a, ...rest } = parsed.data;
  return { data: { ...rest, amountCents: cents } } as const;
}

export async function setBudgetAction(eventId: string, amount: string): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    const cents = amount.trim() ? parseMoneyToCents(amount) : null;
    if (amount.trim() && (cents === null || cents > MAX_CENTS)) return fail("Vnesite veljaven znesek, npr. 1500 ali 1.500,00.");
    await db.update(schema.events).set({ budgetCents: cents }).where(eq(schema.events.id, event.id));
    await publish(event.id, "budget");
    revalidate(event.id);
    return { ok: true, message: cents === null ? "Proračun je odstranjen." : "Proračun je shranjen." };
  });
}

export async function createExpenseAction(eventId: string, input: ExpenseInput): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    const r = readExpense(input);
    if (r.error) return r.error;
    await db.insert(schema.expenses).values({ ...r.data, eventId: event.id });
    await publish(event.id, "budget");
    revalidate(event.id);
    return { ok: true, message: "Strošek je dodan." };
  });
}

export async function updateExpenseAction(eventId: string, id: string, input: ExpenseInput): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    if (!z.uuid().safeParse(id).success) return fail("Strošek ne obstaja.");
    const r = readExpense(input);
    if (r.error) return r.error;
    await db.update(schema.expenses).set(r.data).where(and(eq(schema.expenses.id, id), eq(schema.expenses.eventId, event.id)));
    await publish(event.id, "budget");
    revalidate(event.id);
    return { ok: true, message: "Strošek je posodobljen." };
  });
}

export async function toggleExpensePaidAction(eventId: string, id: string, paid: boolean): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    if (!z.uuid().safeParse(id).success) return fail("Strošek ne obstaja.");
    await db.update(schema.expenses).set({ paid }).where(and(eq(schema.expenses.id, id), eq(schema.expenses.eventId, event.id)));
    await publish(event.id, "budget");
    revalidate(event.id);
    return { ok: true };
  });
}

export async function deleteExpenseAction(eventId: string, id: string): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    if (!z.uuid().safeParse(id).success) return fail("Strošek ne obstaja.");
    await db.delete(schema.expenses).where(and(eq(schema.expenses.id, id), eq(schema.expenses.eventId, event.id)));
    await publish(event.id, "budget");
    revalidate(event.id);
    return { ok: true, message: "Strošek je izbrisan." };
  });
}
