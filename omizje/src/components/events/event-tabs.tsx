"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Armchair, HandPlatter, Images, LayoutDashboard, Megaphone, Settings2, Users, Wallet } from "lucide-react";
import { cn } from "@/lib/utils";

export function EventTabs({ eventId, counts }: { eventId: string; counts: { guests: number; openItems: number } }) {
  const pathname = usePathname();
  const base = `/dogodki/${eventId}`;
  const tabs = [
    { href: base, label: "Pregled", icon: LayoutDashboard, exact: true },
    { href: `${base}/gostje`, label: "Gostje", icon: Users, badge: counts.guests || null },
    { href: `${base}/prispevki`, label: "Kdo kaj prinese", icon: HandPlatter, badge: counts.openItems || null },
    { href: `${base}/sedezni-red`, label: "Sedežni red", icon: Armchair },
    { href: `${base}/obvestila`, label: "Obvestila", icon: Megaphone },
    { href: `${base}/proracun`, label: "Proračun", icon: Wallet },
    { href: `${base}/galerija`, label: "Galerija", icon: Images },
    { href: `${base}/nastavitve`, label: "Nastavitve", icon: Settings2 },
  ];
  return (
    <nav className="-mb-px flex gap-0.5 overflow-x-auto scrollbar-thin [scrollbar-width:none]" aria-label="Razdelki dogodka">
      {tabs.map((t) => {
        const active = t.exact ? pathname === t.href : pathname.startsWith(t.href);
        return (
          <Link
            key={t.href}
            href={t.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-[13.5px] font-medium transition-colors",
              active ? "border-ink text-ink" : "border-transparent text-ink-2 hover:border-line-strong hover:text-ink",
            )}
          >
            <t.icon className={cn("size-4", active ? "text-ink" : "text-ink-3")} />
            {t.label}
            {t.badge != null && <span className="rounded-sm bg-sunken px-1.5 text-[11px] tabular text-ink-2">{t.badge}</span>}
          </Link>
        );
      })}
    </nav>
  );
}
