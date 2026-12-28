import "server-only";
import path from "node:path";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import sharp, { type OutputInfo } from "sharp";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { uploadDir } from "@/lib/env";

export const MAX_UPLOAD_BYTES = 12 * 1024 * 1024;
const ACCEPTED = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "image/avif", "image/gif"]);

export class UploadError extends Error {}

function filePath(storageKey: string, variant: "full" | "sm") {
  const base = path.resolve(uploadDir());
  const resolved = path.resolve(base, variant === "full" ? `${storageKey}.webp` : `${storageKey}-sm.webp`);
  if (!resolved.startsWith(base + path.sep)) throw new Error("Neveljavna pot.");
  return resolved;
}

/**
 * Decodes, auto-orients, downsizes and re-encodes an uploaded image to WebP. Re-encoding strips
 * EXIF metadata (including GPS location from phone photos) and rejects files that are not images.
 */
export async function storeImage(file: File, opts: { kind: "cover" | "contribution" | "gallery"; eventId: string | null; ownerUserId: string | null }) {
  if (file.size === 0) throw new UploadError("Datoteka je prazna.");
  if (file.size > MAX_UPLOAD_BYTES) throw new UploadError("Slika je prevelika (največ 12 MB).");
  if (file.type && !ACCEPTED.has(file.type)) throw new UploadError("Podprte so samo slike (JPG, PNG, WebP, HEIC).");

  const input = Buffer.from(await file.arrayBuffer());
  const maxSide = opts.kind === "cover" ? 2400 : 2000;
  let full: { data: Buffer; info: OutputInfo };
  let small: Buffer;
  try {
    const base = sharp(input, { limitInputPixels: 60_000_000, failOn: "error" }).rotate();
    full = await base.clone().resize({ width: maxSide, height: maxSide, fit: "inside", withoutEnlargement: true }).webp({ quality: 82 }).toBuffer({ resolveWithObject: true });
    small = await base.clone().resize({ width: 640, height: 640, fit: "inside", withoutEnlargement: true }).webp({ quality: 76 }).toBuffer();
  } catch {
    throw new UploadError("Slike ni bilo mogoče prebrati. Poskusite z drugo datoteko.");
  }

  const id = randomUUID();
  const storageKey = `${id.slice(0, 2)}/${id}`;
  await mkdir(path.dirname(filePath(storageKey, "full")), { recursive: true });
  await writeFile(filePath(storageKey, "full"), full.data);
  await writeFile(filePath(storageKey, "sm"), small);

  const [row] = await db
    .insert(schema.media)
    .values({
      id,
      kind: opts.kind,
      eventId: opts.eventId,
      ownerUserId: opts.ownerUserId,
      mime: "image/webp",
      width: full.info.width,
      height: full.info.height,
      bytes: full.data.length,
      storageKey,
    })
    .returning();
  return row;
}

export async function readImage(storageKey: string, variant: "full" | "sm") {
  return readFile(filePath(storageKey, variant));
}

export async function deleteMediaFiles(storageKey: string) {
  await rm(filePath(storageKey, "full"), { force: true });
  await rm(filePath(storageKey, "sm"), { force: true });
}

export async function deleteMedia(id: string) {
  const [row] = await db.delete(schema.media).where(eq(schema.media.id, id)).returning();
  if (row) await deleteMediaFiles(row.storageKey);
}

/** Removes stored files of all media belonging to an event (rows cascade with the event). */
export async function deleteEventFiles(eventId: string) {
  const rows = await db.select({ key: schema.media.storageKey }).from(schema.media).where(eq(schema.media.eventId, eventId));
  await Promise.all(rows.map((r) => deleteMediaFiles(r.key)));
}
