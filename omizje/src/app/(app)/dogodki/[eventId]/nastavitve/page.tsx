import type { Metadata } from "next";
import { getOwnedEventOr404 } from "@/server/access";
import { updateEventAction } from "@/server/actions/events";
import { EventForm } from "@/components/events/event-form";
import { CancelEventButton, DeleteEventDialog, DuplicateDialog, VisibilityForm } from "@/components/events/event-settings";
import { Card, CardBody, CardHeader } from "@/components/ui/card";

export const metadata: Metadata = { title: "Nastavitve dogodka" };

export default async function EventSettingsPage(props: PageProps<"/dogodki/[eventId]/nastavitve">) {
  const { eventId } = await props.params;
  const { event } = await getOwnedEventOr404(eventId);
  return (
    <div className="mx-auto flex w-full max-w-[960px] flex-col gap-10 px-4 py-8 sm:px-8">
      <EventForm
        action={updateEventAction.bind(null, event.id)}
        submitLabel="Shrani spremembe"
        eventId={event.id}
        defaults={{
          title: event.title,
          type: event.type,
          customTypeLabel: event.customTypeLabel ?? "",
          date: event.date,
          startTime: event.startTime?.slice(0, 5) ?? "",
          endTime: event.endTime?.slice(0, 5) ?? "",
          locationName: event.locationName ?? "",
          address: event.address ?? "",
          description: event.description ?? "",
          organizerName: event.organizerName,
          organizerPhone: event.organizerPhone ?? "",
          organizerEmail: event.organizerEmail ?? "",
          rsvpDeadline: event.rsvpDeadline ?? "",
          capacity: event.capacity ? String(event.capacity) : "",
          allowPlusOnes: event.allowPlusOnes,
          defaultPlusOnes: event.defaultPlusOnes,
          allowChildren: event.allowChildren,
          collectDietary: event.collectDietary,
          openRegistration: event.openRegistration,
          coverMediaId: event.coverMediaId,
        }}
      />

      <VisibilityForm
        eventId={event.id}
        defaults={{
          guestListVisibility: event.guestListVisibility,
          showContributions: event.showContributions,
          showClaimerNames: event.showClaimerNames,
          seatingVisibility: event.seatingVisibility,
          showGallery: event.showGallery,
          guestsCanUpload: event.guestsCanUpload,
        }}
      />

      <Card>
        <CardHeader title="Upravljanje dogodka" />
        <CardBody className="flex flex-col gap-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-sm font-medium">Podvoji</div>
              <p className="text-[13px] text-ink-2">Nov dogodek z enakimi nastavitvami, gosti, postavkami in razporeditvijo miz.</p>
            </div>
            <DuplicateDialog eventId={event.id} title={event.title} />
          </div>
          <div className="flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-sm font-medium">{event.cancelledAt ? "Dogodek je odpovedan" : "Odpoved"}</div>
              <p className="text-[13px] text-ink-2">{event.cancelledAt ? "Gostje vidijo obvestilo o odpovedi." : "Gostje vidijo, da je dogodek odpovedan. Podatki ostanejo shranjeni."}</p>
            </div>
            <CancelEventButton eventId={event.id} cancelled={!!event.cancelledAt} />
          </div>
          <div className="flex flex-col gap-3 border-t border-line pt-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <div className="text-sm font-medium text-no">Izbris</div>
              <p className="text-[13px] text-ink-2">Trajno izbriše dogodek in vse podatke gostov.</p>
            </div>
            <DeleteEventDialog eventId={event.id} title={event.title} />
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
