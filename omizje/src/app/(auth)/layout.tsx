import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { Logo } from "@/components/brand/logo";
import { AuthIllustration } from "@/components/brand/auth-illustration";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await getCurrentUser()) redirect("/pregled");
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)]">
      <div className="flex flex-col px-6 py-6 sm:px-10">
        <Link href="/" className="w-fit">
          <Logo />
        </Link>
        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-[380px] animate-fade-up">{children}</div>
        </div>
        <p className="text-xs text-ink-3">Vaši podatki ostanejo na vašem strežniku. Brez oglasov in sledilnikov.</p>
      </div>
      <div className="relative hidden overflow-hidden border-l border-line bg-sunken lg:block">
        <AuthIllustration />
      </div>
    </div>
  );
}
