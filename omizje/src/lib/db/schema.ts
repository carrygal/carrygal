import { sql } from "drizzle-orm";
import {
  type AnyPgColumn,
  bigint,
  boolean,
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  real,
  text,
  time,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const timestamps = {
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date()),
};

/* ───────────────────────────── Organizers & sessions ───────────────────────────── */

export const users = pgTable(
  "users",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    email: text("email").notNull(),
    name: text("name").notNull(),
    phone: text("phone"),
    passwordHash: text("password_hash").notNull(),
    emailOnRsvp: boolean("email_on_rsvp").notNull().default(true),
    ...timestamps,
  },
  (t) => [uniqueIndex("users_email_unique").on(sql`lower(${t.email})`)],
);

export const sessions = pgTable(
  "sessions",
  {
    // SHA-256 hash of the session token; the raw token only ever lives in the cookie.
    id: text("id").primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    userAgent: text("user_agent"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("sessions_user_idx").on(t.userId), index("sessions_expires_idx").on(t.expiresAt)],
);

export const passwordResetTokens = pgTable(
  "password_reset_tokens",
  {
    id: text("id").primaryKey(), // SHA-256 hash
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("password_reset_user_idx").on(t.userId)],
);

/* ───────────────────────────── Media ───────────────────────────── */

export const mediaKind = pgEnum("media_kind", ["cover", "contribution", "gallery"]);

export const media = pgTable(
  "media",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerUserId: uuid("owner_user_id").references(() => users.id, { onDelete: "cascade" }),
    eventId: uuid("event_id").references((): AnyPgColumn => events.id, { onDelete: "cascade" }),
    kind: mediaKind("kind").notNull(),
    mime: text("mime").notNull(),
    width: integer("width").notNull(),
    height: integer("height").notNull(),
    bytes: integer("bytes").notNull(),
    storageKey: text("storage_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("media_event_idx").on(t.eventId)],
);

/* ───────────────────────────── Events ───────────────────────────── */

export const eventType = pgEnum("event_type", [
  "birthday",
  "family_lunch",
  "dinner",
  "wedding",
  "picnic",
  "party",
  "business",
  "custom",
]);

export const guestListVisibility = pgEnum("guest_list_visibility", ["hidden", "count", "names"]);
export const seatingVisibility = pgEnum("seating_visibility", ["hidden", "own", "full"]);

export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    type: eventType("type").notNull().default("party"),
    customTypeLabel: text("custom_type_label"),
    date: date("date", { mode: "string" }).notNull(),
    startTime: time("start_time"),
    endTime: time("end_time"),
    timezone: text("timezone").notNull().default("Europe/Ljubljana"),
    locationName: text("location_name"),
    address: text("address"),
    description: text("description"),
    coverMediaId: uuid("cover_media_id").references(() => media.id, { onDelete: "set null" }),
    organizerName: text("organizer_name").notNull(),
    organizerPhone: text("organizer_phone"),
    organizerEmail: text("organizer_email"),
    rsvpDeadline: date("rsvp_deadline", { mode: "string" }),
    capacity: integer("capacity"),

    allowPlusOnes: boolean("allow_plus_ones").notNull().default(false),
    defaultPlusOnes: integer("default_plus_ones").notNull().default(1),
    allowChildren: boolean("allow_children").notNull().default(true),
    collectDietary: boolean("collect_dietary").notNull().default(true),

    openRegistration: boolean("open_registration").notNull().default(false),
    publicToken: text("public_token").notNull(),

    guestListVisibility: guestListVisibility("guest_list_visibility").notNull().default("count"),
    showContributions: boolean("show_contributions").notNull().default(true),
    showClaimerNames: boolean("show_claimer_names").notNull().default(true),
    seatingVisibility: seatingVisibility("seating_visibility").notNull().default("hidden"),
    showGallery: boolean("show_gallery").notNull().default(false),
    guestsCanUpload: boolean("guests_can_upload").notNull().default(false),

    budgetCents: bigint("budget_cents", { mode: "number" }),
    currency: text("currency").notNull().default("EUR"),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("events_public_token_unique").on(t.publicToken),
    index("events_owner_date_idx").on(t.ownerId, t.date),
    check("events_capacity_positive", sql`${t.capacity} is null or ${t.capacity} > 0`),
    check("events_plus_ones_range", sql`${t.defaultPlusOnes} between 0 and 20`),
    check("events_budget_nonnegative", sql`${t.budgetCents} is null or ${t.budgetCents} >= 0`),
  ],
);

/* ───────────────────────────── Guests ───────────────────────────── */

export const guestGroups = pgTable(
  "guest_groups",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    color: text("color").notNull().default("stone"),
    sort: integer("sort").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [unique("guest_groups_event_name_unique").on(t.eventId, t.name)],
);

export const invitationStatus = pgEnum("invitation_status", ["pending", "yes", "no", "maybe"]);
export const invitationSource = pgEnum("invitation_source", ["organizer", "open_link"]);

export const invitations = pgTable(
  "invitations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    token: text("token").notNull(),
    name: text("name").notNull(),
    email: text("email"),
    phone: text("phone"),
    groupId: uuid("group_id").references(() => guestGroups.id, { onDelete: "set null" }),
    isVip: boolean("is_vip").notNull().default(false),
    privateNote: text("private_note"),
    maxExtraGuests: integer("max_extra_guests").notNull().default(0),
    status: invitationStatus("status").notNull().default("pending"),
    respondedAt: timestamp("responded_at", { withTimezone: true }),
    guestMessage: text("guest_message"),
    source: invitationSource("source").notNull().default("organizer"),
    lastViewedAt: timestamp("last_viewed_at", { withTimezone: true }),
    reminderSentAt: timestamp("reminder_sent_at", { withTimezone: true }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("invitations_token_unique").on(t.token),
    unique("invitations_id_event_unique").on(t.id, t.eventId),
    index("invitations_event_status_idx").on(t.eventId, t.status),
    check("invitations_extra_range", sql`${t.maxExtraGuests} between 0 and 20`),
  ],
);

export const attendeeOrigin = pgEnum("attendee_origin", ["organizer", "guest"]);

export const attendees = pgTable(
  "attendees",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    invitationId: uuid("invitation_id").notNull(),
    eventId: uuid("event_id").notNull(),
    name: text("name").notNull(),
    isPrimary: boolean("is_primary").notNull().default(false),
    isChild: boolean("is_child").notNull().default(false),
    addedBy: attendeeOrigin("added_by").notNull().default("organizer"),
    // null = not answered yet (only meaningful while the invitation is pending/maybe)
    attending: boolean("attending"),
    dietary: text("dietary").array().notNull().default(sql`'{}'::text[]`),
    allergies: text("allergies"),
    note: text("note"),
    sort: integer("sort").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "attendees_invitation_fk",
      columns: [t.invitationId, t.eventId],
      foreignColumns: [invitations.id, invitations.eventId],
    }).onDelete("cascade"),
    foreignKey({ name: "attendees_event_fk", columns: [t.eventId], foreignColumns: [events.id] }).onDelete("cascade"),
    unique("attendees_id_event_unique").on(t.id, t.eventId),
    index("attendees_event_idx").on(t.eventId),
    index("attendees_invitation_idx").on(t.invitationId),
    uniqueIndex("attendees_one_primary").on(t.invitationId).where(sql`${t.isPrimary}`),
  ],
);

/* ───────────────────────────── Contributions ───────────────────────────── */

export const contributionCategory = pgEnum("contribution_category", [
  "food",
  "drinks",
  "desserts",
  "snacks",
  "equipment",
  "other",
]);

export const contributionItems = pgTable(
  "contribution_items",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    category: contributionCategory("category").notNull().default("food"),
    name: text("name").notNull(),
    description: text("description"),
    quantityLabel: text("quantity_label"),
    slots: integer("slots").notNull().default(1),
    deadline: date("deadline", { mode: "string" }),
    instructions: text("instructions"),
    imageMediaId: uuid("image_media_id").references(() => media.id, { onDelete: "set null" }),
    sort: integer("sort").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    index("contribution_items_event_idx").on(t.eventId),
    check("contribution_items_slots_range", sql`${t.slots} between 1 and 100`),
  ],
);

export const contributionClaims = pgTable(
  "contribution_claims",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    itemId: uuid("item_id")
      .notNull()
      .references(() => contributionItems.id, { onDelete: "cascade" }),
    eventId: uuid("event_id").notNull(),
    // null = recorded by the organizer for themselves or someone without an invitation
    invitationId: uuid("invitation_id"),
    claimantName: text("claimant_name"),
    note: text("note"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    foreignKey({
      name: "claims_invitation_fk",
      columns: [t.invitationId, t.eventId],
      foreignColumns: [invitations.id, invitations.eventId],
    }).onDelete("cascade"),
    foreignKey({ name: "claims_event_fk", columns: [t.eventId], foreignColumns: [events.id] }).onDelete("cascade"),
    unique("claims_item_invitation_unique").on(t.itemId, t.invitationId),
    index("claims_event_idx").on(t.eventId),
    check("claims_has_claimant", sql`${t.invitationId} is not null or ${t.claimantName} is not null`),
  ],
);

/* ───────────────────────────── Announcements & notifications ───────────────────────────── */

export const announcementKind = pgEnum("announcement_kind", [
  "info",
  "location_change",
  "time_change",
  "reminder",
  "instructions",
]);

export const announcements = pgTable(
  "announcements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    kind: announcementKind("kind").notNull().default("info"),
    title: text("title").notNull(),
    body: text("body").notNull(),
    pinned: boolean("pinned").notNull().default(false),
    ...timestamps,
  },
  (t) => [index("announcements_event_idx").on(t.eventId, t.createdAt)],
);

export const deliveryStatus = pgEnum("delivery_status", ["sent", "failed", "skipped"]);

export const notificationDeliveries = pgTable(
  "notification_deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    announcementId: uuid("announcement_id").references(() => announcements.id, { onDelete: "set null" }),
    invitationId: uuid("invitation_id").references(() => invitations.id, { onDelete: "set null" }),
    channel: text("channel").notNull(),
    kind: text("kind").notNull(),
    recipient: text("recipient").notNull(),
    status: deliveryStatus("status").notNull(),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("deliveries_event_idx").on(t.eventId, t.createdAt)],
);

/* ───────────────────────────── Budget ───────────────────────────── */

export const expenses = pgTable(
  "expenses",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    category: text("category").notNull().default("other"),
    amountCents: bigint("amount_cents", { mode: "number" }).notNull(),
    paid: boolean("paid").notNull().default(false),
    paidBy: text("paid_by"),
    note: text("note"),
    spentOn: date("spent_on", { mode: "string" }),
    ...timestamps,
  },
  (t) => [
    index("expenses_event_idx").on(t.eventId),
    check("expenses_amount_nonnegative", sql`${t.amountCents} >= 0`),
  ],
);

/* ───────────────────────────── Gallery ───────────────────────────── */

export const eventPhotos = pgTable(
  "event_photos",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    mediaId: uuid("media_id")
      .notNull()
      .references(() => media.id, { onDelete: "cascade" }),
    caption: text("caption"),
    uploadedByInvitationId: uuid("uploaded_by_invitation_id").references(() => invitations.id, {
      onDelete: "set null",
    }),
    uploaderName: text("uploader_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("event_photos_event_idx").on(t.eventId, t.createdAt)],
);

/* ───────────────────────────── Seating ───────────────────────────── */

export const seatingPlans = pgTable(
  "seating_plans",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    roomWidth: integer("room_width").notNull().default(2000),
    roomHeight: integer("room_height").notNull().default(1400),
    gridSize: integer("grid_size").notNull().default(50),
    snapToGrid: boolean("snap_to_grid").notNull().default(true),
    showGrid: boolean("show_grid").notNull().default(true),
    revision: integer("revision").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("seating_plans_event_unique").on(t.eventId),
    unique("seating_plans_id_event_unique").on(t.id, t.eventId),
    check("seating_plans_room_size", sql`${t.roomWidth} between 200 and 20000 and ${t.roomHeight} between 200 and 20000`),
  ],
);

export const planObjects = pgTable(
  "plan_objects",
  {
    // Generated by the editor so that offline edits and undo/redo keep stable identities.
    id: uuid("id").primaryKey(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => seatingPlans.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // 'table' | 'element'
    shape: text("shape").notNull(),
    label: text("label").notNull().default(""),
    number: integer("number"),
    x: real("x").notNull(),
    y: real("y").notNull(),
    width: real("width").notNull(),
    height: real("height").notNull(),
    rotation: real("rotation").notNull().default(0),
    style: text("style").notNull().default("default"),
    seatConfig: jsonb("seat_config").$type<Record<string, number>>(),
    locked: boolean("locked").notNull().default(false),
    z: integer("z").notNull().default(0),
    ...timestamps,
  },
  (t) => [
    index("plan_objects_plan_idx").on(t.planId),
    check("plan_objects_kind", sql`${t.kind} in ('table', 'element')`),
    check("plan_objects_size", sql`${t.width} > 0 and ${t.height} > 0`),
  ],
);

export const planSeats = pgTable(
  "plan_seats",
  {
    id: uuid("id").primaryKey(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => seatingPlans.id, { onDelete: "cascade" }),
    objectId: uuid("object_id")
      .notNull()
      .references(() => planObjects.id, { onDelete: "cascade" }),
    side: text("side").notNull(),
    sideIndex: integer("side_index").notNull(),
    number: integer("number").notNull(),
    // Position and facing angle relative to the table centre (table-local coordinates, cm).
    x: real("x").notNull(),
    y: real("y").notNull(),
    angle: real("angle").notNull(),
    locked: boolean("locked").notNull().default(false),
    status: text("status").notNull().default("open"), // open | reserved | unavailable
    note: text("note"),
  },
  (t) => [
    unique("plan_seats_position_unique").on(t.objectId, t.side, t.sideIndex),
    index("plan_seats_plan_idx").on(t.planId),
    check("plan_seats_status", sql`${t.status} in ('open', 'reserved', 'unavailable')`),
  ],
);

export const seatAssignments = pgTable(
  "seat_assignments",
  {
    seatId: uuid("seat_id")
      .primaryKey()
      .references(() => planSeats.id, { onDelete: "cascade" }),
    attendeeId: uuid("attendee_id").notNull(),
    planId: uuid("plan_id").notNull(),
    eventId: uuid("event_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    // A guest can occupy at most one seat — enforced by the database, not only the UI.
    uniqueIndex("seat_assignments_attendee_unique").on(t.attendeeId),
    foreignKey({
      name: "seat_assignments_attendee_fk",
      columns: [t.attendeeId, t.eventId],
      foreignColumns: [attendees.id, attendees.eventId],
    }).onDelete("cascade"),
    foreignKey({
      name: "seat_assignments_plan_fk",
      columns: [t.planId, t.eventId],
      foreignColumns: [seatingPlans.id, seatingPlans.eventId],
    }).onDelete("cascade"),
    index("seat_assignments_plan_idx").on(t.planId),
  ],
);

export const seatingRules = pgTable(
  "seating_rules",
  {
    id: uuid("id").primaryKey(),
    planId: uuid("plan_id")
      .notNull()
      .references(() => seatingPlans.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // together | apart | table
    attendeeId: uuid("attendee_id")
      .notNull()
      .references(() => attendees.id, { onDelete: "cascade" }),
    otherAttendeeId: uuid("other_attendee_id").references(() => attendees.id, { onDelete: "cascade" }),
    tableId: uuid("table_id").references(() => planObjects.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    index("seating_rules_plan_idx").on(t.planId),
    check(
      "seating_rules_shape",
      sql`(${t.kind} in ('together', 'apart') and ${t.otherAttendeeId} is not null and ${t.otherAttendeeId} <> ${t.attendeeId})
        or (${t.kind} = 'table' and ${t.tableId} is not null)`,
    ),
  ],
);

export type User = typeof users.$inferSelect;
export type Event = typeof events.$inferSelect;
export type Invitation = typeof invitations.$inferSelect;
export type Attendee = typeof attendees.$inferSelect;
export type GuestGroup = typeof guestGroups.$inferSelect;
export type ContributionItem = typeof contributionItems.$inferSelect;
export type ContributionClaim = typeof contributionClaims.$inferSelect;
export type Announcement = typeof announcements.$inferSelect;
export type Expense = typeof expenses.$inferSelect;
export type InvitationStatus = (typeof invitationStatus.enumValues)[number];
export type EventType = (typeof eventType.enumValues)[number];
export type ContributionCategory = (typeof contributionCategory.enumValues)[number];
export type AnnouncementKind = (typeof announcementKind.enumValues)[number];
