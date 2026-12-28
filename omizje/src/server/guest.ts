import "server-only";
import { and, asc, desc, eq, sql as dsql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import type { Event, Invitation } from "@/lib/db/schema";
import { todayIso } from "@/lib/format";
import { tableDisplayName } from "@/lib/seating/geometry";
import type { PlanObject, Room } from "@/lib/seating/types";
import { getAnnouncements, getContributions } from "./queries";
import { getPlanRow, loadPlanDoc } from "./seating";

export function rsvpLockedReason(event: Event) {
  if (event.cancelledAt) return "Dogodek je odpovedan.";
  if (event.date < todayIso()) return "Dogodek je že minil.";
  if (event.rsvpDeadline && todayIso() > event.rsvpDeadline) return "Rok za odgovor je potekel. Za spremembe se obrnite na organizatorja.";
  return null;
}

export async function markViewed(invitationId: string) {
  await db
    .update(schema.invitations)
    .set({ lastViewedAt: new Date() })
    .where(
      and(
        eq(schema.invitations.id, invitationId),
        dsql`(${schema.invitations.lastViewedAt} is null or ${schema.invitations.lastViewedAt} < now() - interval '10 minutes')`,
      ),
    );
}

export type PublicEvent = Pick<
  Event,
  | "id" | "title" | "type" | "customTypeLabel" | "date" | "startTime" | "endTime" | "locationName" | "address" | "description"
  | "coverMediaId" | "organizerName" | "organizerPhone" | "organizerEmail" | "rsvpDeadline" | "capacity" | "allowPlusOnes"
  | "allowChildren" | "collectDietary" | "guestListVisibility" | "showContributions" | "showClaimerNames" | "seatingVisibility"
  | "showGallery" | "guestsCanUpload" | "cancelledAt"
>;

export function toPublicEvent(e: Event): PublicEvent {
  return {
    id: e.id, title: e.title, type: e.type, customTypeLabel: e.customTypeLabel, date: e.date, startTime: e.startTime, endTime: e.endTime,
    locationName: e.locationName, address: e.address, description: e.description, coverMediaId: e.coverMediaId, organizerName: e.organizerName,
    organizerPhone: e.organizerPhone, organizerEmail: e.organizerEmail, rsvpDeadline: e.rsvpDeadline, capacity: e.capacity,
    allowPlusOnes: e.allowPlusOnes, allowChildren: e.allowChildren, collectDietary: e.collectDietary, guestListVisibility: e.guestListVisibility,
    showContributions: e.showContributions, showClaimerNames: e.showClaimerNames, seatingVisibility: e.seatingVisibility, showGallery: e.showGallery,
    guestsCanUpload: e.guestsCanUpload, cancelledAt: e.cancelledAt,
  };
}

export type GuestSeatingView = {
  room: Room;
  objects: PlanObject[];
  /** seatId → display name, or "" when the seat is taken but names are private */
  occupants: Record<string, string>;
  mine: { seatId: string; attendeeName: string; table: string; seatNumber: number }[];
};

/** Everything a guest is allowed to see. Never includes other guests' contact data or notes. */
export async function loadGuestView(event: Event, invitation: Invitation | null) {
  const announcements = await getAnnouncements(event.id);

  const myPeople = invitation
    ? await db
        .select()
        .from(schema.attendees)
        .where(eq(schema.attendees.invitationId, invitation.id))
        .orderBy(desc(schema.attendees.isPrimary), asc(schema.attendees.sort), asc(schema.attendees.createdAt))
    : [];

  // Attendance overview
  let guestList: { count: number; names: string[] | null } | null = null;
  if (event.guestListVisibility !== "hidden") {
    const rows = await db
      .select({ name: schema.attendees.name })
      .from(schema.attendees)
      .innerJoin(schema.invitations, eq(schema.invitations.id, schema.attendees.invitationId))
      .where(and(eq(schema.attendees.eventId, event.id), eq(schema.invitations.status, "yes"), dsql`${schema.attendees.attending} is distinct from false`))
      .orderBy(asc(schema.attendees.name));
    guestList = { count: rows.length, names: event.guestListVisibility === "names" ? rows.map((r) => r.name) : null };
  }

  // Who brings what
  let contributions: {
    id: string; category: string; name: string; description: string | null; quantityLabel: string | null; slots: number;
    deadline: string | null; instructions: string | null; imageMediaId: string | null;
    claims: { mine: boolean; name: string | null; note: string | null }[];
  }[] | null = null;
  if (event.showContributions) {
    const items = await getContributions(event.id);
    contributions = items.map((it) => ({
      id: it.id, category: it.category, name: it.name, description: it.description, quantityLabel: it.quantityLabel, slots: it.slots,
      deadline: it.deadline, instructions: it.instructions, imageMediaId: it.imageMediaId,
      claims: it.claims.map((c) => {
        const mine = !!invitation && c.invitationId === invitation.id;
        return {
          mine,
          name: mine || event.showClaimerNames ? (c.invitationName ?? c.claimantName ?? "Organizator") : null,
          note: mine || event.showClaimerNames ? c.note : null,
        };
      }),
    }));
  }

  // Published seating
  let seating: GuestSeatingView | null = null;
  if (event.seatingVisibility !== "hidden") {
    const plan = await getPlanRow(event.id);
    if (plan) {
      const { doc } = await loadPlanDoc(plan.id);
      if (doc.objects.some((o) => o.kind === "table")) {
        const ids = Object.values(doc.assignments);
        const names = ids.length
          ? await db
              .select({ id: schema.attendees.id, name: schema.attendees.name, invitationId: schema.attendees.invitationId })
              .from(schema.attendees)
              .where(eq(schema.attendees.eventId, event.id))
          : [];
        const nameById = new Map(names.map((n) => [n.id, n]));
        const occupants: Record<string, string> = {};
        const mine: GuestSeatingView["mine"] = [];
        for (const [seatId, attendeeId] of Object.entries(doc.assignments)) {
          const person = nameById.get(attendeeId);
          if (!person) continue;
          const isMine = !!invitation && person.invitationId === invitation.id;
          occupants[seatId] = event.seatingVisibility === "full" || isMine ? person.name : "";
          if (isMine) {
            const table = doc.objects.find((o) => o.seats.some((s) => s.id === seatId));
            const seatIdx = table ? table.seats.findIndex((s) => s.id === seatId) : -1;
            if (table) mine.push({ seatId, attendeeName: person.name, table: tableDisplayName(table), seatNumber: seatIdx + 1 });
          }
        }
        // Seat notes are organizer-only.
        const objects = doc.objects.map((o) => ({ ...o, seats: o.seats.map((s) => ({ ...s, note: null })) }));
        seating = { room: doc.room, objects, occupants, mine };
      }
    }
  }

  // Gallery
  let photos: { id: string; mediaId: string; caption: string | null; uploaderName: string | null; width: number; height: number; mine: boolean }[] | null = null;
  if (event.showGallery) {
    const rows = await db
      .select({
        id: schema.eventPhotos.id,
        mediaId: schema.eventPhotos.mediaId,
        caption: schema.eventPhotos.caption,
        uploaderName: schema.eventPhotos.uploaderName,
        uploadedBy: schema.eventPhotos.uploadedByInvitationId,
        width: schema.media.width,
        height: schema.media.height,
      })
      .from(schema.eventPhotos)
      .innerJoin(schema.media, eq(schema.media.id, schema.eventPhotos.mediaId))
      .where(eq(schema.eventPhotos.eventId, event.id))
      .orderBy(desc(schema.eventPhotos.createdAt));
    photos = rows.map((r) => ({ ...r, mine: !!invitation && r.uploadedBy === invitation.id }));
  }

  return {
    event: toPublicEvent(event),
    announcements: announcements.map((a) => ({ id: a.id, kind: a.kind, title: a.title, body: a.body, pinned: a.pinned, createdAt: a.createdAt.toISOString() })),
    myPeople: myPeople.map((p) => ({
      id: p.id, name: p.name, isPrimary: p.isPrimary, isChild: p.isChild, addedBy: p.addedBy, attending: p.attending,
      dietary: p.dietary, allergies: p.allergies,
    })),
    guestList,
    contributions,
    seating,
    photos,
    lockedReason: rsvpLockedReason(event),
  };
}

export type GuestView = Awaited<ReturnType<typeof loadGuestView>>;
