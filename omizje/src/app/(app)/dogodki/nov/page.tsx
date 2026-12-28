import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth/session";
import { createEventAction } from "@/server/actions/events";
import { EventForm } from "@/components/events/event-form";
import { PageHeader } from "@/components/ui/misc";

export const metadata: Metadata = { title: "Nov dogodek" };

export default async function NewEventPage() {
  const user = await requireUser();
  return (
    <div className="mx-auto w-full max-w-[960px] px-4 py-8 sm:px-8 sm:py-10">
      <Link href="/dogodki" className="text-[13px] font-medium text-ink-2 hover:text-ink">
        ← Moji dogodki
      </Link>
      <PageHeader className="mt-3" title="Nov dogodek" description="Vse podatke lahko pozneje spremenite. Gostje vedno vidijo najnovejšo različico." />
      <div className="mt-8">
        <EventForm
          action={createEventAction}
          submitLabel="Ustvari dogodek"
          defaults={{
            title: "",
            type: "birthday",
            customTypeLabel: "",
            date: "",
            startTime: "",
            endTime: "",
            locationName: "",
            address: "",
            description: "",
            organizerName: user.name,
            organizerPhone: user.phone ?? "",
            organizerEmail: user.email,
            rsvpDeadline: "",
            capacity: "",
            allowPlusOnes: false,
            defaultPlusOnes: 1,
            allowChildren: true,
            collectDietary: true,
            openRegistration: false,
            coverMediaId: null,
          }}
        />
      </div>
    </div>
  );
}
