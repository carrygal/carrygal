"use server";

import { revalidatePath } from "next/cache";
import { and, count, eq, max } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { fail, zodFail, type ActionState } from "@/lib/action";
import { contributionItemSchema, optionalText } from "@/lib/validation";
import { publish } from "@/lib/realtime";
import { assertOwnedEvent } from "@/server/access";
import { guarded, UserError } from "@/server/guard";
import { SUGGESTED_ITEMS } from "@/lib/suggestions";

export type ItemInput = z.input<typeof contributionItemSchema>;

function revalidate(eventId: string) {
  revalidatePath(`/dogodki/${eventId}`, "layout");
  revalidatePath("/pregled");
}

async function validImage(mediaId: string | null, eventId: string) {
  if (!mediaId) return null;
  const [m] = await db
    .select({ id: schema.media.id })
    .from(schema.media)
    .where(and(eq(schema.media.id, mediaId), eq(schema.media.eventId, eventId), eq(schema.media.kind, "contribution")));
  return m?.id ?? null;
}

export async function createItemAction(eventId: string, input: ItemInput): Promise<ActionState<{ id: string }>> {
  return guarded<{ id: string }>(async () => {
    const { event } = await assertOwnedEvent(eventId);
    const parsed = contributionItemSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error);
    const [{ n }] = await db.select({ n: count() }).from(schema.contributionItems).where(eq(schema.contributionItems.eventId, event.id));
    if (n >= 300) return fail("Dosegli ste največje število postavk.");
    const [{ top }] = await db.select({ top: max(schema.contributionItems.sort) }).from(schema.contributionItems).where(eq(schema.contributionItems.eventId, event.id));
    const [row] = await db
      .insert(schema.contributionItems)
      .values({ ...parsed.data, imageMediaId: await validImage(parsed.data.imageMediaId, event.id), eventId: event.id, sort: (top ?? 0) + 1 })
      .returning({ id: schema.contributionItems.id });
    await publish(event.id, "contributions");
    revalidate(event.id);
    return { ok: true, message: "Postavka je dodana.", data: row };
  });
}

export async function updateItemAction(eventId: string, itemId: string, input: ItemInput): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    if (!z.uuid().safeParse(itemId).success) return fail("Postavka ne obstaja.");
    const parsed = contributionItemSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error);
    const image = await validImage(parsed.data.imageMediaId, event.id);
    await db.transaction(async (tx) => {
      const [item] = await tx
        .select()
        .from(schema.contributionItems)
        .where(and(eq(schema.contributionItems.id, itemId), eq(schema.contributionItems.eventId, event.id)))
        .for("update");
      if (!item) throw new UserError("Postavka ne obstaja več.");
      const [{ n }] = await tx.select({ n: count() }).from(schema.contributionClaims).where(eq(schema.contributionClaims.itemId, item.id));
      if (parsed.data.slots < n) {
        throw new UserError(`To postavko je izbralo že ${n} gostov. Število ne more biti manjše, dokler ne odstranite izbir.`);
      }
      await tx
        .update(schema.contributionItems)
        .set({ ...parsed.data, imageMediaId: image })
        .where(eq(schema.contributionItems.id, item.id));
    });
    await publish(event.id, "contributions");
    revalidate(event.id);
    return { ok: true, message: "Postavka je posodobljena." };
  });
}

export async function deleteItemAction(eventId: string, itemId: string): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    if (!z.uuid().safeParse(itemId).success) return fail("Postavka ne obstaja.");
    await db.delete(schema.contributionItems).where(and(eq(schema.contributionItems.id, itemId), eq(schema.contributionItems.eventId, event.id)));
    await publish(event.id, "contributions");
    revalidate(event.id);
    return { ok: true, message: "Postavka je odstranjena." };
  });
}

export async function moveItemAction(eventId: string, itemId: string, direction: -1 | 1): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    const items = await db
      .select({ id: schema.contributionItems.id, category: schema.contributionItems.category })
      .from(schema.contributionItems)
      .where(eq(schema.contributionItems.eventId, event.id))
      .orderBy(schema.contributionItems.sort, schema.contributionItems.createdAt);
    const idx = items.findIndex((i) => i.id === itemId);
    if (idx < 0) return fail("Postavka ne obstaja.");
    // Move within the same category only.
    let j = idx + direction;
    while (j >= 0 && j < items.length && items[j].category !== items[idx].category) j += direction;
    if (j < 0 || j >= items.length) return { ok: true };
    [items[idx], items[j]] = [items[j], items[idx]];
    await db.transaction(async (tx) => {
      for (let i = 0; i < items.length; i++) await tx.update(schema.contributionItems).set({ sort: i }).where(eq(schema.contributionItems.id, items[i].id));
    });
    await publish(event.id, "contributions");
    revalidate(event.id);
    return { ok: true };
  });
}

export async function addSuggestedItemsAction(eventId: string, keys: string[]): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    const list = SUGGESTED_ITEMS[event.type] ?? SUGGESTED_ITEMS.custom;
    const picked = list.filter((s) => keys.includes(s.key));
    if (!picked.length) return fail("Izberite vsaj eno postavko.");
    const [{ top }] = await db.select({ top: max(schema.contributionItems.sort) }).from(schema.contributionItems).where(eq(schema.contributionItems.eventId, event.id));
    await db.insert(schema.contributionItems).values(
      picked.map((s, i) => ({
        eventId: event.id,
        category: s.category,
        name: s.name,
        description: s.description ?? null,
        quantityLabel: s.quantityLabel ?? null,
        slots: s.slots,
        sort: (top ?? 0) + 1 + i,
      })),
    );
    await publish(event.id, "contributions");
    revalidate(event.id);
    return { ok: true, message: `Dodanih postavk: ${picked.length}.` };
  });
}

const organizerClaimSchema = z.object({
  invitationId: z.union([z.literal("").transform(() => null), z.uuid()]).nullable(),
  claimantName: optionalText(120),
  note: optionalText(200),
});

/** Records a claim on behalf of a guest (e.g. agreed by phone) or of the organizer. */
export async function organizerClaimAction(eventId: string, itemId: string, input: z.input<typeof organizerClaimSchema>): Promise<ActionState> {
  return guarded(async () => {
    const { event, user } = await assertOwnedEvent(eventId);
    if (!z.uuid().safeParse(itemId).success) return fail("Postavka ne obstaja.");
    const parsed = organizerClaimSchema.safeParse(input);
    if (!parsed.success) return zodFail(parsed.error);
    const { invitationId, note } = parsed.data;
    const claimantName = invitationId ? null : parsed.data.claimantName || user.name;
    await db.transaction(async (tx) => {
      const [item] = await tx
        .select()
        .from(schema.contributionItems)
        .where(and(eq(schema.contributionItems.id, itemId), eq(schema.contributionItems.eventId, event.id)))
        .for("update");
      if (!item) throw new UserError("Postavka ne obstaja več.");
      if (invitationId) {
        const [inv] = await tx
          .select({ id: schema.invitations.id, status: schema.invitations.status })
          .from(schema.invitations)
          .where(and(eq(schema.invitations.id, invitationId), eq(schema.invitations.eventId, event.id)));
        if (!inv) throw new UserError("Gost ne obstaja.");
        if (inv.status === "no") throw new UserError("Ta gost se dogodka ne udeleži.");
      }
      const claims = await tx.select().from(schema.contributionClaims).where(eq(schema.contributionClaims.itemId, item.id));
      if (invitationId && claims.some((c) => c.invitationId === invitationId)) throw new UserError("Ta gost je postavko že izbral.");
      if (claims.length >= item.slots) throw new UserError("Postavka je že v celoti pokrita.");
      await tx.insert(schema.contributionClaims).values({ itemId: item.id, eventId: event.id, invitationId, claimantName, note });
    });
    await publish(event.id, "contributions");
    revalidate(event.id);
    return { ok: true, message: "Zabeleženo." };
  });
}

export async function removeClaimAction(eventId: string, claimId: string): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    if (!z.uuid().safeParse(claimId).success) return fail("Izbira ne obstaja.");
    await db.delete(schema.contributionClaims).where(and(eq(schema.contributionClaims.id, claimId), eq(schema.contributionClaims.eventId, event.id)));
    await publish(event.id, "contributions");
    revalidate(event.id);
    return { ok: true, message: "Izbira je odstranjena." };
  });
}
