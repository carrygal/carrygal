import type { Metadata } from "next";
import Link from "next/link";
import { appUrl } from "@/lib/env";
import { getOwnedEventOr404 } from "@/server/access";
import { loadGuestView } from "@/server/guest";
import { GuestPage } from "@/components/guest/guest-page";

export const metadata: Metadata = { title: "Predogled za goste" };

export default async function PreviewPage(props: PageProps<"/predogled/[eventId]">) {
  const { eventId } = await props.params;
  const { event } = await getOwnedEventOr404(eventId);
  const view = await loadGuestView(event, null);
  return (
    <>
      <div className="sticky top-0 z-40 flex items-center justify-between gap-3 border-b border-line bg-ink px-4 py-2.5 text-[13px] text-white">
        <span>
          <span className="font-semibold">Predogled</span>
          <span className="text-white/70"> · tako vabilo vidijo gostje (glede na trenutne nastavitve vidnosti)</span>
        </span>
        <Link href={`/dogodki/${event.id}`} className="shrink-0 font-medium underline-offset-4 hover:underline">
          Nazaj na urejanje
        </Link>
      </div>
      <GuestPage
        view={view}
        mode="preview"
        token=""
        invitation={{ name: "Gost", status: "pending", guestMessage: null, maxExtraGuests: event.allowPlusOnes ? event.defaultPlusOnes : 0 }}
        shareUrl={`${appUrl()}/d/${event.publicToken}`}
        icsUrl={null}
      />
    </>
  );
}
