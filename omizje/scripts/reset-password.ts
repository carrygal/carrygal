/**
 * Sets a new random password for an organizer and signs them out everywhere.
 *   npm run user:reset-password -- ana@example.com
 * In Docker:
 *   docker compose exec app node scripts/reset-password.cjs ana@example.com
 * The new password is printed once; the organizer can change it in Nastavitve.
 */
import { randomBytes } from "node:crypto";
import postgres from "postgres";
import { hashPassword } from "../src/lib/auth/password";

async function main() {
  const email = process.argv[2]?.trim();
  if (!email || !email.includes("@")) {
    console.error("Uporaba: reset-password <e-poštni naslov>");
    process.exit(2);
  }
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL ni nastavljen.");
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const [user] = await sql<{ id: string; name: string }[]>`select id, name from users where lower(email) = lower(${email}) limit 1`;
    if (!user) {
      console.error(`Organizator z naslovom ${email} ne obstaja.`);
      process.exitCode = 1;
      return;
    }
    // 16 characters from an unambiguous alphabet (no 0/O, 1/l/I).
    const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = randomBytes(16);
    const password = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
    const hash = await hashPassword(password);
    await sql.begin(async (tx) => {
      await tx`update users set password_hash = ${hash}, updated_at = now() where id = ${user.id}`;
      await tx`delete from sessions where user_id = ${user.id}`;
      await tx`delete from password_reset_tokens where user_id = ${user.id}`;
    });
    console.log(`Novo geslo za ${user.name} (${email}): ${password}`);
    console.log("Vse obstoječe prijave so bile odjavljene. Geslo lahko spremenite v Nastavitvah.");
  } finally {
    await sql.end();
  }
}

main().catch((err) => {
  console.error("Ponastavitev ni uspela:", err);
  process.exit(1);
});
