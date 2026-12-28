import type { Metadata } from "next";
import { ResetForm } from "./reset-form";

export const metadata: Metadata = { title: "Novo geslo" };

export default async function ResetPasswordPage(props: PageProps<"/ponastavi-geslo/[token]">) {
  const { token } = await props.params;
  return (
    <div>
      <h1 className="font-display text-[30px] font-medium leading-tight">Nastavite novo geslo</h1>
      <p className="mt-2 text-sm text-ink-2">Po spremembi boste odjavljeni iz vseh drugih naprav.</p>
      <ResetForm token={token} />
    </div>
  );
}
