"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import { FileUp, Upload } from "lucide-react";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogFooter, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/input";
import { importGuestsAction, type ImportRow } from "@/server/actions/guests";

const HEADER_ALIASES: Record<string, keyof ImportRow> = {
  ime: "name", "ime in priimek": "name", name: "name", gost: "name", naziv: "name",
  "e-pošta": "email", eposta: "email", "e-posta": "email", email: "email", "e-mail": "email", mail: "email",
  telefon: "phone", tel: "phone", phone: "phone", gsm: "phone",
  skupina: "group", group: "group", kategorija: "group",
  dodatni: "extra", spremljevalci: "extra", "+1": "extra", extra: "extra",
};

function splitLine(line: string, delim: string) {
  const out: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') {
      if (q && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else q = !q;
    } else if (c === delim && !q) {
      out.push(cur.trim());
      cur = "";
    } else cur += c;
  }
  out.push(cur.trim());
  return out;
}

/** Parses pasted names or CSV (comma, semicolon or tab separated; optional header row). */
export function parseGuestList(text: string): ImportRow[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  const delim = [";", "\t", ","].find((d) => lines.slice(0, 5).some((l) => l.includes(d))) ?? null;
  let cols: (keyof ImportRow | null)[] = ["name", "email", "phone", "group", "extra"];
  let start = 0;
  if (delim) {
    const header = splitLine(lines[0], delim).map((h) => h.toLowerCase());
    const mapped = header.map((h) => HEADER_ALIASES[h] ?? null);
    if (mapped.includes("name")) {
      cols = mapped;
      start = 1;
    }
  }
  const rows: ImportRow[] = [];
  for (const line of lines.slice(start)) {
    const cells = delim ? splitLine(line, delim) : [line];
    const row: Record<string, unknown> = {};
    cols.forEach((c, i) => {
      if (c && cells[i] !== undefined && cells[i] !== "") row[c] = cells[i];
    });
    const rawName = String(row.name ?? "").trim();
    if (!rawName) continue;
    // "Janez Novak + Marija Novak" → one invitation with two people
    const people = rawName.split(/\s*(?:\+|&)\s*/).map((s) => s.trim()).filter(Boolean);
    const extra = Number(String(row.extra ?? "0").replace(/[^\d]/g, "")) || 0;
    rows.push({
      name: people[0],
      members: people.slice(1),
      email: String(row.email ?? ""),
      phone: String(row.phone ?? ""),
      group: String(row.group ?? ""),
      extra: Math.min(20, extra),
    });
  }
  return rows;
}

export function ImportDialog({ eventId }: { eventId: string }) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [pending, start] = useTransition();
  const file = useRef<HTMLInputElement>(null);
  const rows = useMemo(() => parseGuestList(text), [text]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="secondary">
          <Upload /> Uvozi
        </Button>
      </DialogTrigger>
      <DialogContent title="Uvoz gostov" description="Prilepite seznam imen (vsako v svojo vrstico) ali datoteko CSV iz Excela ali Google Preglednic." size="lg">
        <div className="flex flex-col gap-4">
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            className="font-mono text-[12.5px]"
            placeholder={"Ana Kovač\nJanez Novak + Marija Novak\n\nali CSV z glavo:\nime;e-pošta;telefon;skupina;dodatni\nPeter Zupan;peter@primer.si;041 123 456;Sodelavci;1"}
            aria-label="Seznam gostov"
          />
          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={file}
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) setText(await f.text());
                e.target.value = "";
              }}
            />
            <Button type="button" variant="secondary" size="sm" onClick={() => file.current?.click()}>
              <FileUp /> Izberi datoteko CSV
            </Button>
            <span className="text-xs text-ink-3">Stolpci: ime, e-pošta, telefon, skupina, dodatni. Osebe istega gospodinjstva ločite z »+«.</span>
          </div>
          {rows.length > 0 && (
            <div className="max-h-60 overflow-auto rounded-lg border border-line scrollbar-thin">
              <table className="w-full text-left text-[13px]">
                <thead className="sticky top-0 bg-canvas text-xs text-ink-3">
                  <tr>
                    <th className="px-3 py-2 font-medium">Gost</th>
                    <th className="px-3 py-2 font-medium">E-pošta</th>
                    <th className="px-3 py-2 font-medium">Skupina</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line">
                  {rows.slice(0, 200).map((r, i) => (
                    <tr key={i}>
                      <td className="px-3 py-1.5">
                        {r.name}
                        {r.members?.length ? <span className="text-ink-3"> + {r.members.join(", ")}</span> : null}
                      </td>
                      <td className="px-3 py-1.5 text-ink-2">{r.email}</td>
                      <td className="px-3 py-1.5 text-ink-2">{r.group}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="secondary" onClick={() => setOpen(false)}>
            Prekliči
          </Button>
          <Button
            disabled={!rows.length}
            loading={pending}
            onClick={() =>
              start(async () => {
                const r = await importGuestsAction(eventId, rows);
                if (r?.ok) {
                  toast.success(r.message);
                  setText("");
                  setOpen(false);
                } else if (r) toast.error(r.error);
              })
            }
          >
            Uvozi {rows.length ? `(${rows.length})` : ""}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
