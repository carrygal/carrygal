import type { Metadata } from "next";
import Link from "next/link";
import { LoginForm } from "./login-form";
import { registrationAllowed } from "@/lib/env";

export const metadata: Metadata = { title: "Prijava" };

export default async function LoginPage(props: PageProps<"/prijava">) {
  const sp = await props.searchParams;
  const next = typeof sp.next === "string" ? sp.next : "";
  return (
    <div>
      <h1 className="font-display text-[30px] font-medium leading-tight">Dobrodošli nazaj</h1>
      <p className="mt-2 text-sm text-ink-2">Prijavite se in nadaljujte z načrtovanjem svojih dogodkov.</p>
      <LoginForm next={next} />
      {registrationAllowed() && (
        <p className="mt-6 text-sm text-ink-2">
          Še nimate računa?{" "}
          <Link href="/registracija" className="font-medium text-pine-700 underline-offset-4 hover:underline">
            Ustvarite ga brezplačno
          </Link>
        </p>
      )}
    </div>
  );
}
