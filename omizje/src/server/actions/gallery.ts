"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { fail, type ActionState } from "@/lib/action";
import { optionalText } from "@/lib/validation";
import { publish } from "@/lib/realtime";
import { assertOwnedEvent, getInvitationByToken } from "@/server/access";
import { guarded } from "@/server/guard";
import { deleteMedia } from "@/server/media";

async function removePhoto(eventId: string, photoId: string, invitationId?: string) {
  const conditions = [eq(schema.eventPhotos.id, photoId), eq(schema.eventPhotos.eventId, eventId)];
  if (invitationId) conditions.push(eq(schema.eventPhotos.uploadedByInvitationId, invitationId));
  const [row] = await db.delete(schema.eventPhotos).where(and(...conditions)).returning();
  if (!row) return false;
  await deleteMedia(row.mediaId);
  await publish(eventId, "gallery");
  return true;
}

export async function deletePhotoAction(eventId: string, photoId: string): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    if (!z.uuid().safeParse(photoId).success || !(await removePhoto(event.id, photoId))) return fail("Fotografija ne obstaja več.");
    revalidatePath(`/dogodki/${event.id}`, "layout");
    return { ok: true, message: "Fotografija je izbrisana." };
  });
}

export async function updateCaptionAction(eventId: string, photoId: string, caption: string): Promise<ActionState> {
  return guarded(async () => {
    const { event } = await assertOwnedEvent(eventId);
    const parsed = optionalText(300).safeParse(caption);
    if (!z.uuid().safeParse(photoId).success || !parsed.success) return fail("Neveljaven opis.");
    await db.update(schema.eventPhotos).set({ caption: parsed.data }).where(and(eq(schema.eventPhotos.id, photoId), eq(schema.eventPhotos.eventId, event.id)));
    await publish(event.id, "gallery");
    revalidatePath(`/dogodki/${event.id}`, "layout");
    return { ok: true };
  });
}

/** Guests may remove photos they uploaded themselves. */
export async function deleteOwnPhotoAction(token: string, photoId: string): Promise<ActionState> {
  return guarded(async () => {
    const ctx = await getInvitationByToken(token);
    if (!ctx) return fail("Vabilo ne obstaja več.");
    if (!z.uuid().safeParse(photoId).success || !(await removePhoto(ctx.event.id, photoId, ctx.invitation.id))) return fail("Fotografije ni mogoče izbrisati.");
    revalidatePath(`/v/${token}`);
    return { ok: true, message: "Fotografija je izbrisana." };
  });
}
