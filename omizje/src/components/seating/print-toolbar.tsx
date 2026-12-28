"use client";

import * as React from "react";
import Link from "next/link";
import { ArrowLeft, Download, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";

const SECTIONS = [
  { key: "names", label: "Imena na načrtu" },
  { key: "tables", label: "Seznam po mizah" },
  { key: "index", label: "Abecedni seznam" },
] as const;

type Key = (typeof SECTIONS)[number]["key"];

/** Screen-only controls for the printable seating plan. Choices toggle sections via data attributes on the root. */
export function PrintToolbar({ eventId }: { eventId: string }) {
  const [on, setOn] = React.useState<Record<Key, boolean>>({ names: true, tables: true, index: true });
  React.useEffect(() => {
    const root = document.getElementById("print-root");
    if (!root) return;
    for (const s of SECTIONS) root.toggleAttribute(`data-hide-${s.key}`, !on[s.key]);
  }, [on]);

  return (
    <div className="no-print sticky top-0 z-10 border-b border-line bg-surface/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1100px] flex-wrap items-center gap-x-5 gap-y-3 px-4 py-3 sm:px-6">
        <Button asChild variant="ghost" size="sm">
          <Link href={`/dogodki/${eventId}/sedezni-red`}>
            <ArrowLeft />
            Nazaj na urejanje
          </Link>
        </Button>
        <fieldset className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <legend className="sr-only">Vsebina izpisa</legend>
          {SECTIONS.map((s) => (
            <label key={s.key} className="flex cursor-pointer items-center gap-2 text-[13px] text-ink-2">
              <input
                type="checkbox"
                className="size-4 accent-pine-700"
                checked={on[s.key]}
                onChange={(e) => setOn((p) => ({ ...p, [s.key]: e.target.checked }))}
              />
              {s.label}
            </label>
          ))}
        </fieldset>
        <div className="ml-auto flex items-center gap-2">
          <Button asChild variant="secondary" size="sm">
            <a href={`/api/events/${eventId}/export/seating?format=pdf`}>
              <Download />
              PDF
            </a>
          </Button>
          <Button size="sm" onClick={() => window.print()}>
            <Printer />
            Natisni
          </Button>
        </div>
      </div>
    </div>
  );
}
