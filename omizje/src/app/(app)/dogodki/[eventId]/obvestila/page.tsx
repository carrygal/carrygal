import type { Metadata } from "next";
import { and, count, eq, isNotNull } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { getOwnedEventOr404 } from "@/server/access";
import { getAnnouncements } from "@/server/queries";
import { emailConfigured } from "@/server/notifications/email";
import { formatDateLong, formatTimeRange } from "@/lib/format";
import { AnnouncementsManager } from "@/components/announcements/announcements-manager";

export const metadata: Metadata = { title: "Obvestila" };

export default async function AnnouncementsPage(props: PageProps<"/dogodki/[eventId]/obvestila">) {
  const { eventId } = await props.params;
  const { event } = await getOwnedEventOr404(eventId);
  const [announcements, deliveryRows, statusRows] = await Promise.all([
    getAnnouncements(event.id),
    db
      .select({ id: schema.notificationDeliveries.announcementId, status: schema.notificationDeliveries.status, n: count() })
      .from(schema.notificationDeliveries)
      .where(and(eq(schema.notificationDeliveries.eventId, event.id), isNotNull(schema.notificationDeliveries.announcementId)))
      .groupBy(schema.notificationDeliveries.announcementId, schema.notificationDeliveries.status),
    db
      .select({
        status: schema.invitations.status,
        n: count(),
        withEmail: count(schema.invitations.email),
      })
      .from(schema.invitations)
      .where(eq(schema.invitations.eventId, event.id))
      .groupBy(schema.invitations.status),
  ]);
  const deliveries: Record<string, { sent: number; failed: number; skipped: number }> = {};
  for (const r of deliveryRows) {
    const d = (deliveries[r.id!] ??= { sent: 0, failed: 0, skipped: 0 });
    d[r.status] += r.n;
  }
  const by = (statuses: string[]) =>
    statusRows.filter((r) => statuses.includes(r.status)).reduce((a, r) => ({ total: a.total + r.n, withEmail: a.withEmail + r.withEmail }), { total: 0, withEmail: 0 });
  const where = [event.locationName, event.address].filter(Boolean).join(", ");
  const when = `${formatDateLong(event.date)}${event.startTime ? `, ${formatTimeRange(event.startTime, event.endTime)}` : ""}`;

  return (
    <div className="mx-auto flex w-full max-w-[820px] flex-col gap-6 px-4 py-6 sm:px-8">
      <AnnouncementsManager
        eventId={event.id}
        announcements={announcements}
        deliveries={deliveries}
        emailEnabled={emailConfigured()}
        recipients={{ attending: by(["yes", "maybe"]), all: by(["yes", "maybe", "pending"]), pending: by(["pending"]) }}
        templates={{
          location_change: {
            title: "Nova lokacija",
            body: `Dogodek bo na novi lokaciji: ${where || "…"}.\n\nDatum in ura ostajata enaka (${when}).`,
          },
          time_change: { title: "Nov čas začetka", body: `Dogodek se po novem začne ${when}.\n\nLokacija ostaja enaka${where ? ` (${where})` : ""}.` },
          reminder: { title: "Se vidimo kmalu", body: `Spomnimo vas: ${event.title} bo ${when}${where ? `, ${where}` : ""}.\n\nVeselimo se srečanja!` },
          instructions: { title: "Pomembne informacije", body: "Parkiranje: \nVhod: \nOblačila: " },
        }}
      />
    </div>
  );
}
