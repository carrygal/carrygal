import type { Metadata } from "next";
import { and, count, eq, gt, ne } from "drizzle-orm";
import { CheckCircle2, CircleSlash } from "lucide-react";
import { db, schema } from "@/lib/db";
import { currentSessionId, requireUser } from "@/lib/auth/session";
import { channelStatus } from "@/server/notifications";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/misc";
import { DeleteAccount, PasswordForm, ProfileForm, SessionsCard } from "@/components/account/account-forms";

export const metadata: Metadata = { title: "Nastavitve" };

export default async function AccountSettingsPage() {
  const user = await requireUser();
  const sid = (await currentSessionId()) ?? "";
  const [{ n: others }] = await db
    .select({ n: count() })
    .from(schema.sessions)
    .where(and(eq(schema.sessions.userId, user.id), ne(schema.sessions.id, sid), gt(schema.sessions.expiresAt, new Date())));
  const channels = channelStatus();
  const emailEnabled = channels.find((c) => c.id === "email")?.configured ?? false;

  return (
    <div className="mx-auto flex w-full max-w-[760px] flex-col gap-6 px-4 py-8 sm:px-8 sm:py-10">
      <PageHeader title="Nastavitve" description="Vaš račun organizatorja." />
      <ProfileForm defaults={{ name: user.name, email: user.email, phone: user.phone ?? "", emailOnRsvp: user.emailOnRsvp }} emailEnabled={emailEnabled} />
      <PasswordForm />
      <SessionsCard others={others} />
      <Card>
        <CardHeader title="Obveščanje gostov" description="Kanali, prek katerih lahko aplikacija sama pošilja sporočila." />
        <CardBody className="flex flex-col gap-3">
          {channels.map((c) => (
            <div key={c.id} className="flex items-start gap-3 text-sm">
              {c.configured ? <CheckCircle2 className="mt-0.5 size-4 text-yes" /> : <CircleSlash className="mt-0.5 size-4 text-ink-3" />}
              <div>
                <div className="font-medium">
                  {c.label}: {c.configured ? "nastavljena" : "ni nastavljena"}
                </div>
                <p className="mt-0.5 text-[13px] leading-relaxed text-ink-2">
                  {c.configured
                    ? "Vabila, opomnike in obvestila lahko pošiljate neposredno iz aplikacije. Za vsako sporočilo vidite, ali je bilo dostavljeno strežniku."
                    : "Skrbnik strežnika lahko v datoteki .env nastavi SMTP (SMTP_HOST, SMTP_FROM …). Do takrat povezave delite prek WhatsAppa, SMS-a ali kopirajte; aplikacija ne bo trdila, da je karkoli poslala."}
                </p>
              </div>
            </div>
          ))}
        </CardBody>
      </Card>
      <div className="flex flex-col gap-3 rounded-xl border border-no/25 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="text-sm font-semibold text-no">Izbris računa</div>
          <p className="mt-0.5 text-[13px] text-ink-2">Trajno izbriše račun in vse dogodke.</p>
        </div>
        <DeleteAccount />
      </div>
    </div>
  );
}
