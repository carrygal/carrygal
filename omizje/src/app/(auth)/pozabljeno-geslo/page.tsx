import type { Metadata } from "next";
import Link from "next/link";
import { emailConfigured } from "@/server/notifications/email";
import { ForgotForm } from "./forgot-form";

export const metadata: Metadata = { title: "Pozabljeno geslo" };

export default function ForgotPasswordPage() {
  const configured = emailConfigured();
  return (
    <div>
      <h1 className="font-display text-[30px] font-medium leading-tight">Pozabljeno geslo</h1>
      {configured ? (
        <>
          <p className="mt-2 text-sm text-ink-2">Vnesite e-poštni naslov računa in poslali vam bomo povezavo za nastavitev novega gesla.</p>
          <ForgotForm />
        </>
      ) : (
        <div className="mt-4 rounded-lg border border-line bg-surface p-4 text-sm leading-relaxed text-ink-2">
          Na tem strežniku pošiljanje e-pošte ni nastavljeno, zato ponastavitev gesla po e-pošti ni na voljo. Skrbnik lahko geslo
          ponastavi z ukazom <code className="rounded-xs bg-sunken px-1 py-0.5 text-[12.5px] text-ink">npm run user:reset-password</code>.
        </div>
      )}
      <p className="mt-6 text-sm">
        <Link href="/prijava" className="font-medium text-pine-700 hover:underline">
          ← Nazaj na prijavo
        </Link>
      </p>
    </div>
  );
}
