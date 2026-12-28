import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { isUuid } from "@/lib/tokens";
import { readImage } from "@/server/media";

/**
 * Serves stored images. Media ids are random UUIDv4 values that only appear on pages the
 * viewer is allowed to see (capability URLs), so knowing the id is the access grant.
 */
export async function GET(req: Request, ctx: RouteContext<"/api/media/[id]">) {
  const { id } = await ctx.params;
  if (!isUuid(id)) return new Response("Ni najdeno", { status: 404 });
  const [m] = await db.select().from(schema.media).where(eq(schema.media.id, id)).limit(1);
  if (!m) return new Response("Ni najdeno", { status: 404 });
  const variant = new URL(req.url).searchParams.get("v") === "sm" ? "sm" : "full";
  try {
    const data = await readImage(m.storageKey, variant);
    return new Response(new Uint8Array(data), {
      headers: {
        "Content-Type": m.mime,
        "Cache-Control": "private, max-age=31536000, immutable",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
      },
    });
  } catch {
    return new Response("Ni najdeno", { status: 404 });
  }
}
