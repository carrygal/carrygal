import type { Metadata } from "next";
import { getOwnedEventOr404 } from "@/server/access";
import { getSeatingExport } from "@/server/seating-export";
import { objectBounds } from "@/lib/seating/geometry";
import { dietaryLabel } from "@/lib/constants";
import { formatDateLong, formatTimeRange } from "@/lib/format";
import { StaticPlan, type Occupant } from "@/components/seating/plan-render";
import { PrintToolbar } from "@/components/seating/print-toolbar";

export const metadata: Metadata = { title: "Sedežni red – izpis" };

export default async function PrintSeatingPage(props: PageProps<"/dogodki/[eventId]/sedezni-red/natisni">) {
  const { eventId } = await props.params;
  const { event } = await getOwnedEventOr404(eventId);
  const data = await getSeatingExport(event.id);
  const { doc, tables, index, unseated } = data;

  const occupants: Record<string, Occupant> = {};
  for (const t of tables) for (const s of t.seats) if (s.guest) occupants[s.seatId] = { name: s.guest.name, tentative: s.guest.status === "maybe" };

  const ob = doc.objects.map(objectBounds);
  const minX = Math.min(0, ...ob.map((b) => b.minX)) - 40;
  const minY = Math.min(0, ...ob.map((b) => b.minY)) - 40;
  const maxX = Math.max(doc.room.width, ...ob.map((b) => b.maxX)) + 40;
  const maxY = Math.max(doc.room.height, ...ob.map((b) => b.maxY)) + 40;
  const viewBox = `${minX} ${minY} ${maxX - minX} ${maxY - minY}`;

  const when = [formatDateLong(event.date), event.startTime ? formatTimeRange(event.startTime, event.endTime) : null].filter(Boolean).join(", ");
  const sub = [when, event.locationName].filter(Boolean).join(" · ");
  const seated = index.length;

  const Head = ({ label }: { label: string }) => (
    <header className="mb-5 flex items-end justify-between gap-6 border-b border-line pb-3 print:mb-3 print:pb-2">
      <div className="min-w-0">
        <h1 className="font-display text-[22px] leading-tight text-ink">{event.title}</h1>
        <p className="mt-0.5 text-[12.5px] text-ink-2">{sub}</p>
      </div>
      <p className="shrink-0 text-[10.5px] font-semibold tracking-[0.08em] text-ink-3 uppercase">{label}</p>
    </header>
  );

  return (
    <>
      <PrintToolbar eventId={event.id} />
      <div id="print-root" className="mx-auto flex max-w-[1100px] flex-col gap-6 px-4 py-6 sm:px-6 print:block print:max-w-none print:p-0">
        <section className="print-sheet print-plan rounded-xl border border-line bg-surface p-6 shadow-sm print:rounded-none print:border-0 print:p-0 print:shadow-none">
          <Head label="Sedežni red" />
          {doc.objects.length ? (
            <>
              <svg viewBox={viewBox} className="block h-auto max-h-[72vh] w-full print:h-[150mm] print:max-h-none" role="img" aria-label={`Tloris prostora: ${tables.length} miz, ${seated} posedenih`}>
                <g data-plan="names">
                  <StaticPlan room={doc.room} objects={doc.objects} opts={{ occupants, showNames: true, showSeatNumbers: true }} />
                </g>
                <g data-plan="plain">
                  <StaticPlan room={doc.room} objects={doc.objects} opts={{ occupants, showNames: false, showSeatNumbers: true }} />
                </g>
              </svg>
              <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1 text-[11.5px] text-ink-2">
                <Legend className="border-[#5f8a73] bg-[#dce7e1]" label="Zasedeno" />
                <Legend className="border-[#c9a75a] bg-[#f6eedb]" label="Morda" />
                <Legend className="border-[#c9bfb1] bg-white" label="Prosto" />
                <span className="ml-auto text-ink-3">
                  Mize: {tables.length} · Posedeni: {seated}
                  {unseated.length ? ` · Brez sedeža: ${unseated.length}` : ""}
                </span>
              </div>
            </>
          ) : (
            <p className="py-16 text-center text-[14px] text-ink-3">Načrt še nima miz. Dodajte jih v urejevalniku sedežnega reda.</p>
          )}
        </section>

        {tables.length > 0 && (
          <section data-print-section="tables" className="print-sheet rounded-xl border border-line bg-surface p-6 shadow-sm print:rounded-none print:border-0 print:p-0 print:shadow-none">
            <Head label="Razporeditev po mizah" />
            <div className="columns-1 gap-8 sm:columns-2 print:columns-2">
              {tables.map((t) => (
                <div key={t.obj.id} className="mb-6 break-inside-avoid">
                  <div className="flex items-baseline justify-between border-b border-line pb-1.5">
                    <h2 className="text-[14px] font-semibold text-ink">{t.name}</h2>
                    <span className="text-[12px] text-ink-3 tabular">
                      {t.taken}/{t.usable}
                    </span>
                  </div>
                  <ol className="mt-1.5 space-y-0.5">
                    {t.seats.map((s) => {
                      const g = s.guest;
                      const extra = g ? [g.dietary.map(dietaryLabel).join(", "), g.allergies ? `alergije: ${g.allergies}` : "", s.note ?? ""].filter(Boolean).join("; ") : s.note ?? "";
                      return (
                        <li key={s.seatId} className="grid grid-cols-[1.5rem_1fr_auto] items-baseline gap-2 text-[12.5px]">
                          <span className="text-right text-[11px] text-ink-3 tabular">{s.number}</span>
                          {g ? (
                            <span className="truncate text-ink">
                              {g.name}
                              {g.isChild && <span className="text-ink-3"> (otrok)</span>}
                              {g.status === "maybe" && <span className="text-ink-3"> · morda</span>}
                            </span>
                          ) : (
                            <span className="text-ink-3/80">{s.status === "unavailable" ? "ni na voljo" : s.status === "reserved" ? "rezervirano" : "prosto"}</span>
                          )}
                          <span className="max-w-[16rem] truncate text-[11px] text-ink-2">{extra}</span>
                        </li>
                      );
                    })}
                  </ol>
                </div>
              ))}
            </div>
          </section>
        )}

        {(index.length > 0 || unseated.length > 0) && (
          <section data-print-section="index" className="print-sheet rounded-xl border border-line bg-surface p-6 shadow-sm print:rounded-none print:border-0 print:p-0 print:shadow-none">
            <Head label="Abecedni seznam gostov" />
            <ul className="columns-1 gap-8 sm:columns-2 print:columns-2">
              {index.map((r) => (
                <li key={r.guest.id} className="flex break-inside-avoid items-baseline justify-between gap-3 border-b border-dotted border-line py-1 text-[12.5px]">
                  <span className="truncate text-ink">{r.guest.name}</span>
                  <span className="shrink-0 text-ink-2 tabular">
                    {r.table} · sedež {r.seat}
                  </span>
                </li>
              ))}
            </ul>
            {unseated.length > 0 && (
              <div className="mt-6 break-inside-avoid">
                <h2 className="text-[13px] font-semibold text-ink">Brez sedeža ({unseated.length})</h2>
                <p className="mt-1 text-[12.5px] text-ink-2">{unseated.map((g) => g.name + (g.status === "maybe" ? " (morda)" : "")).join(", ")}</p>
              </div>
            )}
          </section>
        )}
      </div>
    </>
  );
}

function Legend({ className, label }: { className: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className={`inline-block size-3 rounded-[3px] border ${className}`} />
      {label}
    </span>
  );
}
