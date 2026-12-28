"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq, gt, isNull, sql as dsql } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { fail, fdString, zodFail, type ActionState } from "@/lib/action";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, destroyOtherSessions, destroySession, getCurrentUser } from "@/lib/auth/session";
import { limitByIp } from "@/lib/rate-limit";
import { appUrl, registrationAllowed } from "@/lib/env";
import { generateToken, sha256 } from "@/lib/tokens";
import { optionalPhone, requiredText } from "@/lib/validation";
import { emailConfigured, renderEmail, sendEmail } from "@/server/notifications/email";

const emailField = z.string().trim().toLowerCase().pipe(z.email({ error: "Vnesite veljaven e-poštni naslov." }));
const passwordField = z
  .string()
  .min(10, { error: "Geslo naj ima vsaj 10 znakov." })
  .max(200, { error: "Geslo je predolgo." });

function safeNext(next: string) {
  return next.startsWith("/") && !next.startsWith("//") ? next : "/pregled";
}

export async function registerAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  if (!registrationAllowed()) return fail("Registracija novih računov na tem strežniku ni omogočena.");
  const limit = await limitByIp("register", 10, 60 * 60_000);
  if (!limit.ok) return fail("Preveč poskusov. Poskusite znova čez nekaj minut.");

  const parsed = z
    .object({ name: requiredText(120, 2), email: emailField, password: passwordField })
    .safeParse({ name: fdString(fd, "name"), email: fdString(fd, "email"), password: fdString(fd, "password") });
  if (!parsed.success) return zodFail(parsed.error);

  const { name, email, password } = parsed.data;
  const existing = await db
    .select({ id: schema.users.id })
    .from(schema.users)
    .where(eq(dsql`lower(${schema.users.email})`, email))
    .limit(1);
  if (existing.length) return fail("Račun s tem e-poštnim naslovom že obstaja.", { email: ["Ta naslov je že v uporabi."] });

  const [user] = await db
    .insert(schema.users)
    .values({ name, email, passwordHash: await hashPassword(password) })
    .returning({ id: schema.users.id });
  await createSession(user.id);
  redirect("/pregled");
}

export async function loginAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const limit = await limitByIp("login", 20, 15 * 60_000);
  if (!limit.ok) return fail("Preveč poskusov prijave. Počakajte nekaj minut in poskusite znova.");

  const email = fdString(fd, "email").trim().toLowerCase();
  const password = fdString(fd, "password");
  if (!email || !password) return fail("Vnesite e-poštni naslov in geslo.");

  const [user] = await db.select().from(schema.users).where(eq(dsql`lower(${schema.users.email})`, email)).limit(1);
  // Always run a hash comparison to keep response timing uniform.
  const ok = user
    ? await verifyPassword(password, user.passwordHash)
    : await verifyPassword(password, "scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA==$" + "A".repeat(86) + "==");
  if (!user || !ok) return fail("E-poštni naslov ali geslo ni pravilno.");

  await createSession(user.id);
  redirect(safeNext(fdString(fd, "next")));
}

export async function logoutAction() {
  await destroySession();
  redirect("/prijava");
}

export async function requestPasswordResetAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  if (!emailConfigured()) return fail("Pošiljanje e-pošte na tem strežniku ni nastavljeno, zato ponastavitev po e-pošti ni mogoča.");
  const limit = await limitByIp("reset", 5, 60 * 60_000);
  if (!limit.ok) return fail("Preveč zahtevkov. Poskusite znova pozneje.");

  const parsed = emailField.safeParse(fdString(fd, "email"));
  if (!parsed.success) return fail("Vnesite veljaven e-poštni naslov.", { email: ["Vnesite veljaven e-poštni naslov."] });

  const [user] = await db.select().from(schema.users).where(eq(dsql`lower(${schema.users.email})`, parsed.data)).limit(1);
  if (user) {
    const token = generateToken(32);
    await db.insert(schema.passwordResetTokens).values({
      id: sha256(token),
      userId: user.id,
      expiresAt: new Date(Date.now() + 60 * 60_000),
    });
    const { html, text } = renderEmail({
      heading: "Ponastavitev gesla",
      paragraphs: [`Pozdravljeni, ${user.name}.`, "Prejeli smo zahtevo za ponastavitev gesla za vaš račun Omizje. Povezava velja eno uro."],
      cta: { label: "Nastavi novo geslo", url: `${appUrl()}/ponastavi-geslo/${token}` },
      footer: "Če ponastavitve niste zahtevali vi, lahko to sporočilo prezrete.",
    });
    try {
      await sendEmail({ to: user.email, subject: "Ponastavitev gesla – Omizje", html, text });
    } catch {
      return fail("Sporočila ni bilo mogoče poslati. Poskusite znova pozneje.");
    }
  }
  // Same response whether or not the account exists, to avoid account enumeration.
  return { ok: true, message: "Če račun s tem naslovom obstaja, smo vam poslali povezavo za ponastavitev gesla." };
}

export async function resetPasswordAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const token = fdString(fd, "token");
  const parsed = passwordField.safeParse(fdString(fd, "password"));
  if (!parsed.success) return fail(parsed.error.issues[0].message, { password: [parsed.error.issues[0].message] });
  if (fdString(fd, "password") !== fdString(fd, "confirm")) return fail("Gesli se ne ujemata.", { confirm: ["Gesli se ne ujemata."] });

  const [row] = await db
    .select()
    .from(schema.passwordResetTokens)
    .where(
      and(
        eq(schema.passwordResetTokens.id, sha256(token)),
        gt(schema.passwordResetTokens.expiresAt, new Date()),
        isNull(schema.passwordResetTokens.usedAt),
      ),
    )
    .limit(1);
  if (!row) return fail("Povezava za ponastavitev ni veljavna ali je potekla.");

  await db.transaction(async (tx) => {
    await tx.update(schema.users).set({ passwordHash: await hashPassword(parsed.data) }).where(eq(schema.users.id, row.userId));
    await tx.update(schema.passwordResetTokens).set({ usedAt: new Date() }).where(eq(schema.passwordResetTokens.id, row.id));
    await tx.delete(schema.sessions).where(eq(schema.sessions.userId, row.userId));
  });
  await createSession(row.userId);
  redirect("/pregled");
}

export async function updateProfileAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return fail("Prijava je potekla.");
  const parsed = z
    .object({ name: requiredText(120, 2), email: emailField, phone: optionalPhone, emailOnRsvp: z.boolean() })
    .safeParse({
      name: fdString(fd, "name"),
      email: fdString(fd, "email"),
      phone: fdString(fd, "phone"),
      emailOnRsvp: fdString(fd, "emailOnRsvp") === "on",
    });
  if (!parsed.success) return zodFail(parsed.error);
  if (parsed.data.email !== user.email.toLowerCase()) {
    const taken = await db
      .select({ id: schema.users.id })
      .from(schema.users)
      .where(eq(dsql`lower(${schema.users.email})`, parsed.data.email))
      .limit(1);
    if (taken.length) return fail("Ta e-poštni naslov že uporablja drug račun.", { email: ["Naslov je že v uporabi."] });
  }
  await db.update(schema.users).set(parsed.data).where(eq(schema.users.id, user.id));
  revalidatePath("/", "layout");
  return { ok: true, message: "Profil je posodobljen." };
}

export async function changePasswordAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return fail("Prijava je potekla.");
  const [row] = await db.select({ hash: schema.users.passwordHash }).from(schema.users).where(eq(schema.users.id, user.id));
  if (!(await verifyPassword(fdString(fd, "current"), row.hash))) {
    return fail("Trenutno geslo ni pravilno.", { current: ["Trenutno geslo ni pravilno."] });
  }
  const parsed = passwordField.safeParse(fdString(fd, "password"));
  if (!parsed.success) return fail(parsed.error.issues[0].message, { password: [parsed.error.issues[0].message] });
  if (fdString(fd, "password") !== fdString(fd, "confirm")) return fail("Gesli se ne ujemata.", { confirm: ["Gesli se ne ujemata."] });
  await db.update(schema.users).set({ passwordHash: await hashPassword(parsed.data) }).where(eq(schema.users.id, user.id));
  await destroyOtherSessions(user.id);
  return { ok: true, message: "Geslo je spremenjeno. Odjavljeni ste bili iz drugih naprav." };
}

export async function logoutOtherSessionsAction(): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return fail("Prijava je potekla.");
  await destroyOtherSessions(user.id);
  return { ok: true, message: "Odjavljeni ste iz vseh drugih naprav." };
}

export async function deleteAccountAction(_prev: ActionState, fd: FormData): Promise<ActionState> {
  const user = await getCurrentUser();
  if (!user) return fail("Prijava je potekla.");
  const [row] = await db.select({ hash: schema.users.passwordHash }).from(schema.users).where(eq(schema.users.id, user.id));
  if (!(await verifyPassword(fdString(fd, "password"), row.hash))) return fail("Geslo ni pravilno.", { password: ["Geslo ni pravilno."] });
  const { deleteEventFiles } = await import("@/server/media");
  const events = await db.select({ id: schema.events.id }).from(schema.events).where(eq(schema.events.ownerId, user.id));
  for (const e of events) await deleteEventFiles(e.id);
  await db.delete(schema.users).where(eq(schema.users.id, user.id));
  await destroySession();
  redirect("/");
}
