import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Armchair, BellRing, Check, HandPlatter, LockKeyhole, Send, Smartphone } from "lucide-react";
import { getCurrentUser } from "@/lib/auth/session";
import { registrationAllowed } from "@/lib/env";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { SamplePlan } from "@/components/marketing/sample-plan";

export const metadata: Metadata = {
  title: { absolute: "Omizje – vabila, potrditve in sedežni red za vaš dogodek" },
};

const FEATURES = [
  {
    icon: Send,
    title: "Vabila, na katera se odgovori v nekaj sekundah",
    body: "Vsak gost dobi svojo povezavo. Brez registracije sporoči, ali pride, koga pripelje, kaj ne sme jesti – in odgovor kadar koli popravi.",
  },
  {
    icon: HandPlatter,
    title: "Kdo kaj prinese",
    body: "Določite, kaj potrebujete in koliko. Gostje izberejo sami, preostale količine se sproti posodabljajo, dve torti pa se ne moreta zgoditi po pomoti.",
  },
  {
    icon: Armchair,
    title: "Sedežni red, ki ga res uporabite",
    body: "Narišite prostor z mizami, plesiščem in vhodom, povlecite goste na sedeže in postavite pravila. Predlog razporeditve nikoli ne prepiše vaših odločitev.",
  },
  {
    icon: BellRing,
    title: "Obvestila na enem mestu",
    body: "Spremembe ure, parkiranje, navodila – gostje jih vidijo na svoji strani. E-pošto pošljemo le, če je nastavljena, in vedno jasno pokažemo, kaj je bilo poslano.",
  },
] as const;

export default async function Home() {
  if (await getCurrentUser()) redirect("/pregled");
  const canRegister = registrationAllowed();

  return (
    <div className="min-h-dvh bg-canvas">
      <header className="mx-auto flex max-w-[1180px] items-center justify-between px-5 py-5 sm:px-8">
        <Logo />
        <nav className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link href="/prijava">Prijava</Link>
          </Button>
          {canRegister && (
            <Button asChild size="sm">
              <Link href="/registracija">Ustvari račun</Link>
            </Button>
          )}
        </nav>
      </header>

      <main>
        <section className="mx-auto grid max-w-[1180px] items-center gap-12 px-5 pb-16 pt-8 sm:px-8 lg:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)] lg:pb-24 lg:pt-14">
          <div className="animate-fade-up">
            <p className="text-[13px] font-medium text-clay-600">Za rojstne dneve, kosila, poroke in zabave</p>
            <h1 className="mt-4 font-display text-[40px] leading-[1.06] font-medium text-ink sm:text-[54px]">
              Povabite, uskladite in posedite goste – na enem mestu.
            </h1>
            <p className="mt-5 max-w-[34rem] text-[16.5px] leading-relaxed text-ink-2">
              Omizje zbere vabila, potrditve udeležbe, seznam, kdo kaj prinese, in sedežni red. Vi ohranite pregled, gostje pa
              odgovorijo s telefonom brez prijave.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Button asChild size="lg">
                <Link href={canRegister ? "/registracija" : "/prijava"}>{canRegister ? "Začnite načrtovati" : "Prijava"}</Link>
              </Button>
              {canRegister && (
                <Button asChild variant="secondary" size="lg">
                  <Link href="/prijava">Že imam račun</Link>
                </Button>
              )}
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-[13.5px] text-ink-2">
              {["Gostje brez računov", "Deluje na telefonu", "Brez oglasov in sledilnikov"].map((t) => (
                <li key={t} className="flex items-center gap-1.5">
                  <Check className="size-4 text-pine-600" aria-hidden />
                  {t}
                </li>
              ))}
            </ul>
          </div>

          <figure className="relative animate-fade-up [animation-delay:80ms]">
            <div className="overflow-hidden rounded-2xl border border-line bg-surface p-3 shadow-[0_1px_2px_rgb(29_26_22/0.04),0_12px_32px_-12px_rgb(29_26_22/0.14)] sm:p-4">
              <div className="rounded-xl bg-[#f4f0ea] p-2 sm:p-3">
                <SamplePlan className="block h-auto w-full" />
              </div>
            </div>
            <figcaption className="mt-3 text-center text-[12.5px] text-ink-3">Primer sedežnega reda, izrisan z urejevalnikom v aplikaciji.</figcaption>
          </figure>
        </section>

        <section className="border-y border-line bg-surface">
          <div className="mx-auto grid max-w-[1180px] gap-x-12 gap-y-10 px-5 py-16 sm:grid-cols-2 sm:px-8 lg:py-20">
            {FEATURES.map((f) => (
              <div key={f.title} className="flex gap-4">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-line bg-canvas text-pine-700">
                  <f.icon className="size-5" aria-hidden />
                </span>
                <div>
                  <h2 className="text-[16.5px] font-semibold text-ink">{f.title}</h2>
                  <p className="mt-1.5 text-[14.5px] leading-relaxed text-ink-2">{f.body}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="mx-auto grid max-w-[1180px] gap-10 px-5 py-16 sm:px-8 md:grid-cols-2 lg:py-20">
          <div className="flex gap-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-line bg-surface text-pine-700">
              <Smartphone className="size-5" aria-hidden />
            </span>
            <div>
              <h2 className="font-display text-[24px] font-medium text-ink">Gostje odgovorijo s telefonom</h2>
              <p className="mt-2 text-[14.5px] leading-relaxed text-ink-2">
                Povezavo pošljete po sporočilu, e-pošti ali s kodo QR. Gost vidi podrobnosti dogodka, potrdi udeležbo, izbere, kaj prinese,
                in najde svoje mesto za mizo.
              </p>
            </div>
          </div>
          <div className="flex gap-4">
            <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-line bg-surface text-pine-700">
              <LockKeyhole className="size-5" aria-hidden />
            </span>
            <div>
              <h2 className="font-display text-[24px] font-medium text-ink">Zasebnost na prvem mestu</h2>
              <p className="mt-2 text-[14.5px] leading-relaxed text-ink-2">
                Vi določite, kaj gostje vidijo: seznam udeležencev, prispevke, sedežni red. Kontakti, opombe in prehranske posebnosti ostanejo
                vidni samo vam, podatki pa na vašem strežniku.
              </p>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-[1180px] px-5 pb-20 sm:px-8">
          <div className="flex flex-col items-start justify-between gap-6 rounded-2xl bg-pine-700 px-7 py-9 text-[#fbf9f5] sm:flex-row sm:items-center sm:px-10">
            <div>
              <p className="font-display text-[26px] leading-tight font-medium">Prvi dogodek pripravite v nekaj minutah.</p>
              <p className="mt-1.5 text-[14.5px] text-[#d9e4dd]">Ustvarite dogodek, dodajte goste in pošljite povezave.</p>
            </div>
            <Button asChild size="lg" className="bg-[#fbf9f5] text-pine-800 hover:bg-white">
              <Link href={canRegister ? "/registracija" : "/prijava"}>{canRegister ? "Ustvari račun" : "Prijava"}</Link>
            </Button>
          </div>
        </section>
      </main>

      <footer className="border-t border-line">
        <div className="mx-auto flex max-w-[1180px] flex-wrap items-center justify-between gap-3 px-5 py-6 text-[12.5px] text-ink-3 sm:px-8">
          <Logo compact />
          <p>Omizje · načrtovanje dogodkov na lastnem strežniku</p>
        </div>
      </footer>
    </div>
  );
}
