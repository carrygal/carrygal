import "server-only";
import { cache } from "react";
import { notFound } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getCurrentUser, requireUser } from "@/lib/auth/session";
import { isUuid, TOKEN_PATTERN } from "@/lib/tokens";

export class AccessError extends Error {}

/** Loads an event owned by the signed-in organizer, or renders 404. For pages. */
export const getOwnedEventOr404 = cache(async (eventId: string) => {
  const user = await requireUser();
  if (!isUuid(eventId)) notFound();
  const [event] = await db
    .select()
    .from(schema.events)
    .where(and(eq(schema.events.id, eventId), eq(schema.events.ownerId, user.id)))
    .limit(1);
  if (!event) notFound();
  return { user, event };
});

/** Same check for Server Actions / Route Handlers: throws instead of rendering. */
export async function assertOwnedEvent(eventId: unknown) {
  const user = await getCurrentUser();
  if (!user) throw new AccessError("Prijava je potekla. Prijavite se znova.");
  if (!isUuid(eventId)) throw new AccessError("Dogodek ne obstaja.");
  const [event] = await db
    .select()
    .from(schema.events)
    .where(and(eq(schema.events.id, eventId), eq(schema.events.ownerId, user.id)))
    .limit(1);
  if (!event) throw new AccessError("Dogodek ne obstaja ali do njega nimate dostopa.");
  return { user, event };
}

/** Resolves a personal invitation token to the invitation and its event. */
export const getInvitationByToken = cache(async (token: string) => {
  if (!TOKEN_PATTERN.test(token)) return null;
  const rows = await db
    .select({ invitation: schema.invitations, event: schema.events })
    .from(schema.invitations)
    .innerJoin(schema.events, eq(schema.events.id, schema.invitations.eventId))
    .where(eq(schema.invitations.token, token))
    .limit(1);
  return rows[0] ?? null;
});

export const getEventByPublicToken = cache(async (token: string) => {
  if (!TOKEN_PATTERN.test(token)) return null;
  const [event] = await db.select().from(schema.events).where(eq(schema.events.publicToken, token)).limit(1);
  return event ?? null;
});
