"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Dialog as D } from "radix-ui";
import { CalendarDays, LayoutGrid, LogOut, Menu, Plus, Settings, X } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/misc";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/menu";
import { logoutAction } from "@/server/actions/auth";
import { cn } from "@/lib/utils";
import { formatDateShort } from "@/lib/format";

export type SidebarEvent = { id: string; title: string; date: string; cancelled: boolean };

const NAV = [
  { href: "/pregled", label: "Pregled", icon: LayoutGrid },
  { href: "/dogodki", label: "Moji dogodki", icon: CalendarDays },
  { href: "/nastavitve", label: "Nastavitve", icon: Settings },
];

function NavContent({ user, events, onNavigate }: { user: { name: string; email: string }; events: SidebarEvent[]; onNavigate?: () => void }) {
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/dogodki" ? pathname === "/dogodki" || pathname === "/dogodki/nov" : pathname === href || pathname.startsWith(href + "/");

  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center px-5">
        <Link href="/pregled" onClick={onNavigate}>
          <Logo />
        </Link>
      </div>
      <div className="px-3">
        <Button asChild variant="secondary" className="w-full justify-start">
          <Link href="/dogodki/nov" onClick={onNavigate}>
            <Plus />
            Nov dogodek
          </Link>
        </Button>
      </div>
      <nav className="mt-5 flex flex-col gap-0.5 px-3" aria-label="Glavna navigacija">
        {NAV.map((item) => (
          <Link
            key={item.href}
            href={item.href}
            onClick={onNavigate}
            aria-current={isActive(item.href) ? "page" : undefined}
            className={cn(
              "flex h-9 items-center gap-3 rounded-md px-2.5 text-sm font-medium text-ink-2 transition-colors hover:bg-sunken hover:text-ink",
              "aria-[current=page]:bg-surface aria-[current=page]:text-ink aria-[current=page]:shadow-xs aria-[current=page]:ring-1 aria-[current=page]:ring-line",
            )}
          >
            <item.icon className="size-4 text-ink-3" />
            {item.label}
          </Link>
        ))}
      </nav>

      {events.length > 0 && (
        <div className="mt-7 min-h-0 flex-1 overflow-y-auto px-3 scrollbar-thin">
          <div className="px-2.5 pb-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-ink-3">Prihajajoči</div>
          <ul className="flex flex-col gap-0.5">
            {events.map((e) => {
              const active = pathname.startsWith(`/dogodki/${e.id}`);
              return (
                <li key={e.id}>
                  <Link
                    href={`/dogodki/${e.id}`}
                    onClick={onNavigate}
                    className={cn(
                      "group flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] transition-colors hover:bg-sunken",
                      active ? "bg-sunken text-ink" : "text-ink-2",
                    )}
                  >
                    <span className={cn("size-1.5 shrink-0 rounded-full", e.cancelled ? "bg-no/60" : active ? "bg-pine-500" : "bg-line-strong")} />
                    <span className="min-w-0 flex-1 truncate font-medium">{e.title}</span>
                    <span className="shrink-0 text-[11.5px] tabular text-ink-3">{formatDateShort(e.date, false)}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
      {events.length === 0 && <div className="flex-1" />}

      <div className="border-t border-line p-3">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button className="flex w-full items-center gap-3 rounded-md p-2 text-left transition-colors hover:bg-sunken">
              <Avatar name={user.name} tone="pine" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-ink">{user.name}</span>
                <span className="block truncate text-xs text-ink-3">{user.email}</span>
              </span>
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent side="top" align="start" className="w-56">
            <DropdownMenuItem asChild>
              <Link href="/nastavitve" onClick={onNavigate}>
                <Settings />
                Nastavitve računa
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => logoutAction()}>
              <LogOut />
              Odjava
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

export function AppSidebar(props: { user: { name: string; email: string }; events: SidebarEvent[] }) {
  return (
    <aside className="no-print sticky top-0 hidden h-dvh w-[248px] shrink-0 border-r border-line bg-canvas lg:block">
      <NavContent {...props} />
    </aside>
  );
}

export function MobileTopBar(props: { user: { name: string; email: string }; events: SidebarEvent[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="no-print sticky top-0 z-30 flex h-14 items-center justify-between border-b border-line bg-canvas/90 px-4 backdrop-blur-md lg:hidden">
      <Link href="/pregled">
        <Logo />
      </Link>
      <D.Root open={open} onOpenChange={setOpen}>
        <D.Trigger asChild>
          <Button variant="ghost" size="icon" aria-label="Odpri meni">
            <Menu />
          </Button>
        </D.Trigger>
        <D.Portal>
          <D.Overlay className="fixed inset-0 z-50 bg-ink/30 data-[state=open]:animate-in data-[state=open]:fade-in-0" />
          <D.Content className="fixed inset-y-0 left-0 z-50 w-[280px] max-w-[85vw] border-r border-line bg-canvas shadow-lg data-[state=open]:animate-in data-[state=open]:slide-in-from-left">
            <D.Title className="sr-only">Meni</D.Title>
            <D.Description className="sr-only">Glavna navigacija</D.Description>
            <D.Close asChild>
              <Button variant="ghost" size="icon-sm" className="absolute right-3 top-4" aria-label="Zapri meni">
                <X />
              </Button>
            </D.Close>
            <NavContent {...props} onNavigate={() => setOpen(false)} />
          </D.Content>
        </D.Portal>
      </D.Root>
    </div>
  );
}
