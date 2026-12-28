import type { Metadata } from "next";
import { Suspense } from "react";
import { appUrl } from "@/lib/env";
import { getOwnedEventOr404 } from "@/server/access";
import { getDietarySummary, getGroups, getGuestList } from "@/server/queries";
import { emailConfigured } from "@/server/notifications/email";
import { DietarySummary, GuestsManager } from "@/components/guests/guests-manager";

export const metadata: Metadata = { title: "Gostje" };

export default async function GuestsPage(props: PageProps<"/dogodki/[eventId]/gostje">) {
  const { eventId } = await props.params;
  const { event } = await getOwnedEventOr404(eventId);
  const [guests, groups, dietary] = await Promise.all([getGuestList(event.id), getGroups(event.id), event.collectDietary ? getDietarySummary(event.id) : null]);
  return (
    <div className="mx-auto flex w-full max-w-[1200px] flex-col gap-6 px-4 py-6 sm:px-8">
      <Suspense>
        <GuestsManager
          eventId={event.id}
          eventTitle={event.title}
          appUrl={appUrl()}
          guests={guests}
          groups={groups}
          emailEnabled={emailConfigured()}
          settings={{
            allowPlusOnes: event.allowPlusOnes,
            defaultPlusOnes: event.defaultPlusOnes,
            allowChildren: event.allowChildren,
            collectDietary: event.collectDietary,
          }}
        />
      </Suspense>
      {dietary && <DietarySummary summary={dietary} />}
    </div>
  );
}
