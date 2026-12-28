/**
 * Applies pending database migrations. Used both in development (`npm run db:migrate`)
 * and by the Docker entrypoint before the server starts.
 */
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import path from "node:path";

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL ni nastavljen.");
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  const migrationsFolder = process.env.MIGRATIONS_DIR ?? path.join(process.cwd(), "drizzle");
  await migrate(drizzle(sql), { migrationsFolder });
  await sql.end();
  console.log("Migracije baze so uveljavljene.");
}

main().catch((err) => {
  console.error("Migracija ni uspela:", err);
  process.exit(1);
});
