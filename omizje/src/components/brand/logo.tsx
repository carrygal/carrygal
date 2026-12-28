import { cn } from "@/lib/utils";

/** Brand mark: a round table seen from above, with six chairs. */
export function LogoMark({ className }: { className?: string }) {
  const chairs = Array.from({ length: 6 }, (_, i) => {
    const a = (i / 6) * Math.PI * 2 - Math.PI / 2;
    return { x: 16 + Math.cos(a) * 11.5, y: 16 + Math.sin(a) * 11.5, r: (a * 180) / Math.PI + 90 };
  });
  return (
    <svg viewBox="0 0 32 32" className={cn("size-7", className)} aria-hidden>
      <rect width="32" height="32" rx="8" fill="var(--color-pine-700)" />
      <circle cx="16" cy="16" r="6.2" fill="#f7f4ef" />
      {chairs.map((c, i) => (
        <rect
          key={i}
          x={c.x - 2.1}
          y={c.y - 1.5}
          width="4.2"
          height="3"
          rx="1.1"
          fill={i === 0 ? "var(--color-clay-400)" : "#f7f4ef"}
          opacity={i === 0 ? 1 : 0.85}
          transform={`rotate(${c.r} ${c.x} ${c.y})`}
        />
      ))}
    </svg>
  );
}

export function Logo({ className, compact }: { className?: string; compact?: boolean }) {
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)}>
      <LogoMark />
      {!compact && <span className="font-display text-[21px] font-medium tracking-tight text-ink">Omizje</span>}
    </span>
  );
}
