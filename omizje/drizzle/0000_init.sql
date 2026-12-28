CREATE TYPE "public"."announcement_kind" AS ENUM('info', 'location_change', 'time_change', 'reminder', 'instructions');--> statement-breakpoint
CREATE TYPE "public"."attendee_origin" AS ENUM('organizer', 'guest');--> statement-breakpoint
CREATE TYPE "public"."contribution_category" AS ENUM('food', 'drinks', 'desserts', 'snacks', 'equipment', 'other');--> statement-breakpoint
CREATE TYPE "public"."delivery_status" AS ENUM('sent', 'failed', 'skipped');--> statement-breakpoint
CREATE TYPE "public"."event_type" AS ENUM('birthday', 'family_lunch', 'dinner', 'wedding', 'picnic', 'party', 'business', 'custom');--> statement-breakpoint
CREATE TYPE "public"."guest_list_visibility" AS ENUM('hidden', 'count', 'names');--> statement-breakpoint
CREATE TYPE "public"."invitation_source" AS ENUM('organizer', 'open_link');--> statement-breakpoint
CREATE TYPE "public"."invitation_status" AS ENUM('pending', 'yes', 'no', 'maybe');--> statement-breakpoint
CREATE TYPE "public"."media_kind" AS ENUM('cover', 'contribution', 'gallery');--> statement-breakpoint
CREATE TYPE "public"."seating_visibility" AS ENUM('hidden', 'own', 'full');--> statement-breakpoint
CREATE TABLE "announcements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"kind" "announcement_kind" DEFAULT 'info' NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"pinned" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "attendees" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"invitation_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"name" text NOT NULL,
	"is_primary" boolean DEFAULT false NOT NULL,
	"is_child" boolean DEFAULT false NOT NULL,
	"added_by" "attendee_origin" DEFAULT 'organizer' NOT NULL,
	"attending" boolean,
	"dietary" text[] DEFAULT '{}'::text[] NOT NULL,
	"allergies" text,
	"note" text,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "attendees_id_event_unique" UNIQUE("id","event_id")
);
--> statement-breakpoint
CREATE TABLE "contribution_claims" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"item_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"invitation_id" uuid,
	"claimant_name" text,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "claims_item_invitation_unique" UNIQUE("item_id","invitation_id"),
	CONSTRAINT "claims_has_claimant" CHECK ("contribution_claims"."invitation_id" is not null or "contribution_claims"."claimant_name" is not null)
);
--> statement-breakpoint
CREATE TABLE "contribution_items" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"category" "contribution_category" DEFAULT 'food' NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"quantity_label" text,
	"slots" integer DEFAULT 1 NOT NULL,
	"deadline" date,
	"instructions" text,
	"image_media_id" uuid,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "contribution_items_slots_range" CHECK ("contribution_items"."slots" between 1 and 100)
);
--> statement-breakpoint
CREATE TABLE "event_photos" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"media_id" uuid NOT NULL,
	"caption" text,
	"uploaded_by_invitation_id" uuid,
	"uploader_name" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_id" uuid NOT NULL,
	"title" text NOT NULL,
	"type" "event_type" DEFAULT 'party' NOT NULL,
	"custom_type_label" text,
	"date" date NOT NULL,
	"start_time" time,
	"end_time" time,
	"timezone" text DEFAULT 'Europe/Ljubljana' NOT NULL,
	"location_name" text,
	"address" text,
	"description" text,
	"cover_media_id" uuid,
	"organizer_name" text NOT NULL,
	"organizer_phone" text,
	"organizer_email" text,
	"rsvp_deadline" date,
	"capacity" integer,
	"allow_plus_ones" boolean DEFAULT false NOT NULL,
	"default_plus_ones" integer DEFAULT 1 NOT NULL,
	"allow_children" boolean DEFAULT true NOT NULL,
	"collect_dietary" boolean DEFAULT true NOT NULL,
	"open_registration" boolean DEFAULT false NOT NULL,
	"public_token" text NOT NULL,
	"guest_list_visibility" "guest_list_visibility" DEFAULT 'count' NOT NULL,
	"show_contributions" boolean DEFAULT true NOT NULL,
	"show_claimer_names" boolean DEFAULT true NOT NULL,
	"seating_visibility" "seating_visibility" DEFAULT 'hidden' NOT NULL,
	"show_gallery" boolean DEFAULT false NOT NULL,
	"guests_can_upload" boolean DEFAULT false NOT NULL,
	"budget_cents" bigint,
	"currency" text DEFAULT 'EUR' NOT NULL,
	"cancelled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "events_capacity_positive" CHECK ("events"."capacity" is null or "events"."capacity" > 0),
	CONSTRAINT "events_plus_ones_range" CHECK ("events"."default_plus_ones" between 0 and 20),
	CONSTRAINT "events_budget_nonnegative" CHECK ("events"."budget_cents" is null or "events"."budget_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "expenses" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"title" text NOT NULL,
	"category" text DEFAULT 'other' NOT NULL,
	"amount_cents" bigint NOT NULL,
	"paid" boolean DEFAULT false NOT NULL,
	"paid_by" text,
	"note" text,
	"spent_on" date,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "expenses_amount_nonnegative" CHECK ("expenses"."amount_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "guest_groups" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"name" text NOT NULL,
	"color" text DEFAULT 'stone' NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "guest_groups_event_name_unique" UNIQUE("event_id","name")
);
--> statement-breakpoint
CREATE TABLE "invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"token" text NOT NULL,
	"name" text NOT NULL,
	"email" text,
	"phone" text,
	"group_id" uuid,
	"is_vip" boolean DEFAULT false NOT NULL,
	"private_note" text,
	"max_extra_guests" integer DEFAULT 0 NOT NULL,
	"status" "invitation_status" DEFAULT 'pending' NOT NULL,
	"responded_at" timestamp with time zone,
	"guest_message" text,
	"source" "invitation_source" DEFAULT 'organizer' NOT NULL,
	"last_viewed_at" timestamp with time zone,
	"reminder_sent_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitations_id_event_unique" UNIQUE("id","event_id"),
	CONSTRAINT "invitations_extra_range" CHECK ("invitations"."max_extra_guests" between 0 and 20)
);
--> statement-breakpoint
CREATE TABLE "media" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid,
	"event_id" uuid,
	"kind" "media_kind" NOT NULL,
	"mime" text NOT NULL,
	"width" integer NOT NULL,
	"height" integer NOT NULL,
	"bytes" integer NOT NULL,
	"storage_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "notification_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"announcement_id" uuid,
	"invitation_id" uuid,
	"channel" text NOT NULL,
	"kind" text NOT NULL,
	"recipient" text NOT NULL,
	"status" "delivery_status" NOT NULL,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "password_reset_tokens" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"used_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "plan_objects" (
	"id" uuid PRIMARY KEY NOT NULL,
	"plan_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"shape" text NOT NULL,
	"label" text DEFAULT '' NOT NULL,
	"number" integer,
	"x" real NOT NULL,
	"y" real NOT NULL,
	"width" real NOT NULL,
	"height" real NOT NULL,
	"rotation" real DEFAULT 0 NOT NULL,
	"style" text DEFAULT 'default' NOT NULL,
	"seat_config" jsonb,
	"locked" boolean DEFAULT false NOT NULL,
	"z" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plan_objects_kind" CHECK ("plan_objects"."kind" in ('table', 'element')),
	CONSTRAINT "plan_objects_size" CHECK ("plan_objects"."width" > 0 and "plan_objects"."height" > 0)
);
--> statement-breakpoint
CREATE TABLE "plan_seats" (
	"id" uuid PRIMARY KEY NOT NULL,
	"plan_id" uuid NOT NULL,
	"object_id" uuid NOT NULL,
	"side" text NOT NULL,
	"side_index" integer NOT NULL,
	"number" integer NOT NULL,
	"x" real NOT NULL,
	"y" real NOT NULL,
	"angle" real NOT NULL,
	"locked" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"note" text,
	CONSTRAINT "plan_seats_position_unique" UNIQUE("object_id","side","side_index"),
	CONSTRAINT "plan_seats_status" CHECK ("plan_seats"."status" in ('open', 'reserved', 'unavailable'))
);
--> statement-breakpoint
CREATE TABLE "seat_assignments" (
	"seat_id" uuid PRIMARY KEY NOT NULL,
	"attendee_id" uuid NOT NULL,
	"plan_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "seating_plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"room_width" integer DEFAULT 2000 NOT NULL,
	"room_height" integer DEFAULT 1400 NOT NULL,
	"grid_size" integer DEFAULT 50 NOT NULL,
	"snap_to_grid" boolean DEFAULT true NOT NULL,
	"show_grid" boolean DEFAULT true NOT NULL,
	"revision" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seating_plans_id_event_unique" UNIQUE("id","event_id"),
	CONSTRAINT "seating_plans_room_size" CHECK ("seating_plans"."room_width" between 200 and 20000 and "seating_plans"."room_height" between 200 and 20000)
);
--> statement-breakpoint
CREATE TABLE "seating_rules" (
	"id" uuid PRIMARY KEY NOT NULL,
	"plan_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"attendee_id" uuid NOT NULL,
	"other_attendee_id" uuid,
	"table_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "seating_rules_shape" CHECK (("seating_rules"."kind" in ('together', 'apart') and "seating_rules"."other_attendee_id" is not null and "seating_rules"."other_attendee_id" <> "seating_rules"."attendee_id")
        or ("seating_rules"."kind" = 'table' and "seating_rules"."table_id" is not null))
);
--> statement-breakpoint
CREATE TABLE "sessions" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"name" text NOT NULL,
	"phone" text,
	"password_hash" text NOT NULL,
	"email_on_rsvp" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "announcements" ADD CONSTRAINT "announcements_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendees" ADD CONSTRAINT "attendees_invitation_fk" FOREIGN KEY ("invitation_id","event_id") REFERENCES "public"."invitations"("id","event_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "attendees" ADD CONSTRAINT "attendees_event_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contribution_claims" ADD CONSTRAINT "contribution_claims_item_id_contribution_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."contribution_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contribution_claims" ADD CONSTRAINT "claims_invitation_fk" FOREIGN KEY ("invitation_id","event_id") REFERENCES "public"."invitations"("id","event_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contribution_claims" ADD CONSTRAINT "claims_event_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contribution_items" ADD CONSTRAINT "contribution_items_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "contribution_items" ADD CONSTRAINT "contribution_items_image_media_id_media_id_fk" FOREIGN KEY ("image_media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_photos" ADD CONSTRAINT "event_photos_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_photos" ADD CONSTRAINT "event_photos_media_id_media_id_fk" FOREIGN KEY ("media_id") REFERENCES "public"."media"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_photos" ADD CONSTRAINT "event_photos_uploaded_by_invitation_id_invitations_id_fk" FOREIGN KEY ("uploaded_by_invitation_id") REFERENCES "public"."invitations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_cover_media_id_media_id_fk" FOREIGN KEY ("cover_media_id") REFERENCES "public"."media"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expenses" ADD CONSTRAINT "expenses_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "guest_groups" ADD CONSTRAINT "guest_groups_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "invitations" ADD CONSTRAINT "invitations_group_id_guest_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."guest_groups"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_owner_user_id_users_id_fk" FOREIGN KEY ("owner_user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media" ADD CONSTRAINT "media_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_announcement_id_announcements_id_fk" FOREIGN KEY ("announcement_id") REFERENCES "public"."announcements"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notification_deliveries" ADD CONSTRAINT "notification_deliveries_invitation_id_invitations_id_fk" FOREIGN KEY ("invitation_id") REFERENCES "public"."invitations"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_objects" ADD CONSTRAINT "plan_objects_plan_id_seating_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."seating_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_seats" ADD CONSTRAINT "plan_seats_plan_id_seating_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."seating_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "plan_seats" ADD CONSTRAINT "plan_seats_object_id_plan_objects_id_fk" FOREIGN KEY ("object_id") REFERENCES "public"."plan_objects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seat_assignments" ADD CONSTRAINT "seat_assignments_seat_id_plan_seats_id_fk" FOREIGN KEY ("seat_id") REFERENCES "public"."plan_seats"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seat_assignments" ADD CONSTRAINT "seat_assignments_attendee_fk" FOREIGN KEY ("attendee_id","event_id") REFERENCES "public"."attendees"("id","event_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seat_assignments" ADD CONSTRAINT "seat_assignments_plan_fk" FOREIGN KEY ("plan_id","event_id") REFERENCES "public"."seating_plans"("id","event_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seating_plans" ADD CONSTRAINT "seating_plans_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seating_rules" ADD CONSTRAINT "seating_rules_plan_id_seating_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."seating_plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seating_rules" ADD CONSTRAINT "seating_rules_attendee_id_attendees_id_fk" FOREIGN KEY ("attendee_id") REFERENCES "public"."attendees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seating_rules" ADD CONSTRAINT "seating_rules_other_attendee_id_attendees_id_fk" FOREIGN KEY ("other_attendee_id") REFERENCES "public"."attendees"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "seating_rules" ADD CONSTRAINT "seating_rules_table_id_plan_objects_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."plan_objects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "sessions" ADD CONSTRAINT "sessions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "announcements_event_idx" ON "announcements" USING btree ("event_id","created_at");--> statement-breakpoint
CREATE INDEX "attendees_event_idx" ON "attendees" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "attendees_invitation_idx" ON "attendees" USING btree ("invitation_id");--> statement-breakpoint
CREATE UNIQUE INDEX "attendees_one_primary" ON "attendees" USING btree ("invitation_id") WHERE "attendees"."is_primary";--> statement-breakpoint
CREATE INDEX "claims_event_idx" ON "contribution_claims" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "contribution_items_event_idx" ON "contribution_items" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "event_photos_event_idx" ON "event_photos" USING btree ("event_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "events_public_token_unique" ON "events" USING btree ("public_token");--> statement-breakpoint
CREATE INDEX "events_owner_date_idx" ON "events" USING btree ("owner_id","date");--> statement-breakpoint
CREATE INDEX "expenses_event_idx" ON "expenses" USING btree ("event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invitations_token_unique" ON "invitations" USING btree ("token");--> statement-breakpoint
CREATE INDEX "invitations_event_status_idx" ON "invitations" USING btree ("event_id","status");--> statement-breakpoint
CREATE INDEX "media_event_idx" ON "media" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "deliveries_event_idx" ON "notification_deliveries" USING btree ("event_id","created_at");--> statement-breakpoint
CREATE INDEX "password_reset_user_idx" ON "password_reset_tokens" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "plan_objects_plan_idx" ON "plan_objects" USING btree ("plan_id");--> statement-breakpoint
CREATE INDEX "plan_seats_plan_idx" ON "plan_seats" USING btree ("plan_id");--> statement-breakpoint
CREATE UNIQUE INDEX "seat_assignments_attendee_unique" ON "seat_assignments" USING btree ("attendee_id");--> statement-breakpoint
CREATE INDEX "seat_assignments_plan_idx" ON "seat_assignments" USING btree ("plan_id");--> statement-breakpoint
CREATE UNIQUE INDEX "seating_plans_event_unique" ON "seating_plans" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "seating_rules_plan_idx" ON "seating_rules" USING btree ("plan_id");--> statement-breakpoint
CREATE INDEX "sessions_user_idx" ON "sessions" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "sessions_expires_idx" ON "sessions" USING btree ("expires_at");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_unique" ON "users" USING btree (lower("email"));