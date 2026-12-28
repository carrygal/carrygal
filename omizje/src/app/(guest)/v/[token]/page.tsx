import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { appUrl } from "@/lib/env";
import { getInvitationByToken } from "@/server/access";
import { loadGuestView, markViewed } from "@/server/guest";
import { GuestPage } from "@/components/guest/guest-page";
import { LiveRefresh } from "@/components/realtime";
import { InvitationGone } from "@/components/guest/invitation-gone";

export async function generateMetadata(props: PageProps<"/v/[token]">): Promise<Metadata> {
  const { token } = await props.params;
  const ctx = await getInvitationByToken(token);
  return { title: ctx ? ctx.event.title : "Vabilo" };
}

export default async function InvitationPage(props: PageProps<"/v/[token]">) {
  const { token } = await props.params;
  const sp = await props.searchParams;
  const ctx = await getInvitationByToken(token);
  if (!ctx) return <InvitationGone />;
  const { invitation, event } = ctx;
  const view = await loadGuestView(event, invitation);
  await markViewed(invitation.id);
  if (!view) notFound();
  return (
    <>
      <LiveRefresh url={`/api/guest/${token}/stream`} />
      <GuestPage
        view={view}
        mode="invitation"
        token={token}
        invitation={{ name: invitation.name, status: invitation.status, guestMessage: invitation.guestMessage, maxExtraGuests: invitation.maxExtraGuests }}
        shareUrl={`${appUrl()}/v/${token}`}
        icsUrl={`/v/${token}/koledar.ics`}
        isNew={sp.novo === "1"}
      />
    </>
  );
}
