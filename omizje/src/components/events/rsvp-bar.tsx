import type { EventStats } from "@/server/queries";
import { cn } from "@/lib/utils";

/** Stacked bar of invitation statuses. */
export function RsvpBar({ stats, className }: { stats: EventStats; className?: string }) {
  const total = stats.invitations;
  if (!total) return <div className={cn("h-1.5 rounded-full bg-sunken", className)} />;
  const seg = [
    { n: stats.yes, cls: "bg-yes" },
    { n: stats.maybe, cls: "bg-maybe" },
    { n: stats.no, cls: "bg-no/70" },
    { n: stats.pending, cls: "bg-line-strong" },
  ];
  return (
    <div className={cn("flex h-1.5 gap-[2px] overflow-hidden rounded-full", className)} role="img" aria-label={`Prihaja ${stats.yes}, morda ${stats.maybe}, ne prihaja ${stats.no}, brez odgovora ${stats.pending}`}>
      {seg.filter((s) => s.n > 0).map((s, i) => (
        <div key={i} className={cn("h-full first:rounded-l-full last:rounded-r-full", s.cls)} style={{ width: `${(s.n / total) * 100}%` }} />
      ))}
    </div>
  );
}
