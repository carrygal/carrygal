import type { Metadata } from "next";
import Link from "next/link";
import { registrationAllowed } from "@/lib/env";
import { RegisterForm } from "./register-form";

export const metadata: Metadata = { title: "Registracija" };

export default function RegisterPage() {
  if (!registrationAllowed()) {
    return (
      <div>
        <h1 className="font-display text-[30px] font-medium leading-tight">Registracija ni odprta</h1>
        <p className="mt-2 text-sm leading-relaxed text-ink-2">
          Skrbnik tega strežnika je onemogočil ustvarjanje novih računov. Če račun že imate, se lahko{" "}
          <Link href="/prijava" className="font-medium text-pine-700 hover:underline">
            prijavite
          </Link>
          .
        </p>
      </div>
    );
  }
  return (
    <div>
      <h1 className="font-display text-[30px] font-medium leading-tight">Ustvarite račun</h1>
      <p className="mt-2 text-sm text-ink-2">Račun potrebujete samo vi kot organizator. Gostje odgovarjajo brez registracije.</p>
      <RegisterForm />
      <p className="mt-6 text-sm text-ink-2">
        Že imate račun?{" "}
        <Link href="/prijava" className="font-medium text-pine-700 underline-offset-4 hover:underline">
          Prijavite se
        </Link>
      </p>
    </div>
  );
}
