/**
 * Database-backed tests for the rules that must hold on the server no matter what a client sends.
 * Run with TEST_DATABASE_URL pointing to a migrated, disposable database:
 *   TEST_DATABASE_URL=postgres://… npm run test:integration
 */
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("next/cache", () => ({ revalidatePath: () => {}, revalidateTag: () => {}, updateTag: () => {} }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined, set: () => {}, delete: () => {} }),
  headers: async () => new Headers(),
}));

const url = process.env.TEST_DATABASE_URL;
if (url) process.env.DATABASE_URL = url;

if (!url) {
  it.skip("server rules (database) – set TEST_DATABASE_URL to run", () => {});
} else describe("server rules (database)", async () => {
  const { db, schema, sql } = await import("@/lib/db");
  const { generateToken } = await import("@/lib/tokens");
  const { claimItemAction } = await import("@/server/actions/rsvp");
  const { savePlan } = await import("@/server/seating-save");
  const { ensurePlan, loadPlanDoc } = await import("@/server/seating");
  const { createTable } = await import("@/lib/seating/ops");
  const { eq } = await import("drizzle-orm");

  let eventId = "";
  let otherEventId = "";
  const people: Record<string, string> = {};
  const tokens: string[] = [];

  beforeAll(async () => {
    const [user] = await db
      .insert(schema.users)
      .values({ email: `test-${Date.now()}@example.test`, name: "Test", passwordHash: "x" })
      .returning();
    const mkEvent = async (title: string) =>
      (
        await db
          .insert(schema.events)
          .values({ ownerId: user.id, title, date: "2099-06-01", organizerName: "Test", publicToken: generateToken(), showContributions: true })
          .returning()
      )[0];
    eventId = (await mkEvent("Integracijski test")).id;
    otherEventId = (await mkEvent("Drug dogodek")).id;

    const invite = async (name: string, status: "yes" | "no" | "maybe", members: string[]) => {
      const token = generateToken();
      const [inv] = await db.insert(schema.invitations).values({ eventId, token, name, status }).returning();
      tokens.push(token);
      for (const [i, m] of members.entries()) {
        const [a] = await db
          .insert(schema.attendees)
          .values({ eventId, invitationId: inv.id, name: m, isPrimary: i === 0, attending: status === "no" ? false : true })
          .returning();
        people[m] = a.id;
      }
      return inv;
    };
    await invite("Družina A", "yes", ["Ana", "Bor"]);
    await invite("Cene", "yes", ["Cene"]);
    await invite("Dora", "maybe", ["Dora"]);
    await invite("Eva", "yes", ["Eva"]);
    await invite("Franc", "no", ["Franc"]);
  });

  afterAll(async () => {
    await db.delete(schema.events).where(eq(schema.events.id, eventId));
    await db.delete(schema.events).where(eq(schema.events.id, otherEventId));
    await sql.end({ timeout: 2 });
  });

  it("never overbooks a contribution item, even under concurrent claims", async () => {
    const [item] = await db.insert(schema.contributionItems).values({ eventId, name: "Sladica", slots: 2 }).returning();
    const attending = tokens.slice(0, 4); // A, Cene, Dora (maybe), Eva
    const results = await Promise.all(attending.map((t) => claimItemAction(t, item.id, "")));
    const ok = results.filter((r) => r?.ok).length;
    expect(ok).toBe(2);
    const claims = await db.select().from(schema.contributionClaims).where(eq(schema.contributionClaims.itemId, item.id));
    expect(claims).toHaveLength(2);
    expect(results.filter((r) => r && !r.ok).every((r) => !r!.ok && /prevzel/.test(r!.error))).toBe(true);
  });

  it("refuses claims from guests who declined", async () => {
    const [item] = await db.insert(schema.contributionItems).values({ eventId, name: "Pijača", slots: 5 }).returning();
    const r = await claimItemAction(tokens[4], item.id, "");
    expect(r?.ok).toBe(false);
  });

  it("saves a plan, rejects stale revisions and drops invalid assignments", async () => {
    const plan = await ensurePlan(eventId);
    const { doc, revision } = await loadPlanDoc(plan.id);
    const table = createTable(doc, "round", 400, 400);
    const [s1, s2, s3, s4] = table.seats;
    const next = {
      ...doc,
      objects: [table],
      assignments: {
        [s1.id]: people.Ana,
        [s2.id]: people.Ana, // same person twice → one is dropped
        [s3.id]: people.Franc, // declined → dropped
        [s4.id]: people.Cene,
      },
      rules: [{ id: crypto.randomUUID(), kind: "apart" as const, attendeeId: people.Ana, otherAttendeeId: people.Cene, tableId: null }],
    };
    const r = await savePlan(eventId, revision, next);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.revision).toBe(revision + 1);
    expect(r.dropped.map((d) => d.reason).sort()).toEqual(["duplicate", "not_attending"]);

    const saved = await loadPlanDoc(plan.id);
    expect(saved.revision).toBe(revision + 1);
    expect(saved.doc.objects).toHaveLength(1);
    expect(saved.doc.objects[0].seats).toHaveLength(table.seats.length);
    const assigned = Object.values(saved.doc.assignments);
    expect(assigned.sort()).toEqual([people.Ana, people.Cene].sort());
    expect(saved.doc.rules).toHaveLength(1);

    // Another window still on the old revision cannot overwrite it.
    const stale = await savePlan(eventId, revision, next);
    expect(stale).toEqual({ ok: false, status: 409, revision: revision + 1 });
  });

  it("counts tables, seats, claims and people per event in the overview queries", async () => {
    const { getSeatingSummaries, getContributionSummaries } = await import("@/server/queries");
    const plan = await ensurePlan(eventId);
    const { doc } = await loadPlanDoc(plan.id);
    const seats = doc.objects.flatMap((o) => o.seats).filter((s) => s.status !== "unavailable").length;
    expect(seats).toBeGreaterThan(0);

    const seating = await getSeatingSummaries([eventId, otherEventId]);
    expect(seating.get(eventId)).toEqual({ tables: 1, seats, assigned: 2 });
    expect(seating.get(otherEventId)).toEqual({ tables: 0, seats: 0, assigned: 0 });

    // "Sladica" (2 slots, both claimed) and "Pijača" (5 slots, none claimed) from the tests above.
    const contrib = await getContributionSummaries([eventId]);
    expect(contrib.get(eventId)).toEqual({ items: 2, slots: 7, claimed: 2, openItems: 1 });
  });

  it("rejects malformed documents and ids that belong to another event", async () => {
    const plan = await ensurePlan(eventId);
    const { doc, revision } = await loadPlanDoc(plan.id);
    expect((await savePlan(eventId, revision, { nonsense: true })).ok).toBe(false);

    // Take over a table id from another event's plan.
    const otherPlan = await ensurePlan(otherEventId);
    const other = await loadPlanDoc(otherPlan.id);
    const foreign = createTable(other.doc, "round", 300, 300);
    const saved = await savePlan(otherEventId, other.revision, { ...other.doc, objects: [foreign] });
    expect(saved.ok).toBe(true);
    const hijack = await savePlan(eventId, revision, { ...doc, objects: [...doc.objects, foreign] });
    expect(hijack).toMatchObject({ ok: false, status: 400 });
    // The other event's table is untouched.
    expect((await loadPlanDoc(otherPlan.id)).doc.objects.map((o) => o.id)).toEqual([foreign.id]);
  });
});
