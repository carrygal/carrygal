import type { Metadata } from "next";
import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getOwnedEventOr404 } from "@/server/access";
import { GalleryManager } from "@/components/gallery/gallery-manager";

export const metadata: Metadata = { title: "Galerija" };

export default async function GalleryPage(props: PageProps<"/dogodki/[eventId]/galerija">) {
  const { eventId } = await props.params;
  const { event } = await getOwnedEventOr404(eventId);
  const rows = await db
    .select({
      id: schema.eventPhotos.id,
      mediaId: schema.eventPhotos.mediaId,
      caption: schema.eventPhotos.caption,
      uploaderName: schema.eventPhotos.uploaderName,
      createdAt: schema.eventPhotos.createdAt,
      invitationId: schema.eventPhotos.uploadedByInvitationId,
    })
    .from(schema.eventPhotos)
    .where(eq(schema.eventPhotos.eventId, event.id))
    .orderBy(desc(schema.eventPhotos.createdAt));
  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 py-6 sm:px-8">
      <GalleryManager
        eventId={event.id}
        photos={rows.map(({ invitationId, ...r }) => ({ ...r, byGuest: !!invitationId }))}
        showGallery={event.showGallery}
        guestsCanUpload={event.guestsCanUpload}
      />
    </div>
  );
}
