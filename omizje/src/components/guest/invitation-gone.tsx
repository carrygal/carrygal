import { MailX } from "lucide-react";
import { LogoMark } from "@/components/brand/logo";

export function InvitationGone({ reason }: { reason?: string }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-canvas px-6 text-center">
      <div className="flex size-12 items-center justify-center rounded-full border border-line bg-surface text-ink-3">
        <MailX className="size-5" />
      </div>
      <h1 className="mt-5 font-display text-2xl font-medium">Vabila ni mogoče odpreti</h1>
      <p className="mt-2 max-w-sm text-sm leading-relaxed text-ink-2">
        {reason ?? "Povezava ni veljavna ali pa je organizator vabilo odstranil. Preverite, ali ste kopirali celotno povezavo, ali se obrnite na organizatorja."}
      </p>
      <LogoMark className="mt-10 size-6 opacity-60" />
    </div>
  );
}
