import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { appUrl } from "@/lib/env";
import { getEventByPublicToken } from "@/server/access";
import { loadGuestView } from "@/server/guest";
import { GuestPage } from "@/components/guest/guest-page";
import { InvitationGone } from "@/components/guest/invitation-gone";

export async function generateMetadata(props: PageProps<"/d/[token]">): Promise<Metadata> {
  const { token } = await props.params;
  const event = await getEventByPublicToken(token);
  return { title: event && event.openRegistration ? event.title : "Vabilo" };
}

export default async function OpenRegistrationPage(props: PageProps<"/d/[token]">) {
  const { token } = await props.params;
  const event = await getEventByPublicToken(token);
  if (!event || !event.openRegistration) {
    return <InvitationGone reason="Ta povezava ni več aktivna. Za novo povezavo se obrnite na organizatorja." />;
  }
  // Someone who already registered on this device continues on their personal page.
  const jar = await cookies();
  const remembered = jar.get(`omizje_inv_${event.id.slice(0, 8)}`)?.value;
  if (remembered) {
    const [inv] = await db.select({ token: schema.invitations.token, eventId: schema.invitations.eventId }).from(schema.invitations).where(eq(schema.invitations.token, remembered)).limit(1);
    if (inv && inv.eventId === event.id) redirect(`/v/${inv.token}`);
  }
  const view = await loadGuestView(event, null);
  return <GuestPage view={view} mode="open" token={token} invitation={null} shareUrl={`${appUrl()}/d/${token}`} icsUrl={null} />;
}
