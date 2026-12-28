import * as React from "react";
import { cn, initials } from "@/lib/utils";
import { STATUS_META } from "@/lib/constants";
import type { InvitationStatus } from "@/lib/db/schema";
import { Badge } from "./badge";

export function EmptyState({
  icon,
  title,
  description,
  action,
  className,
  compact,
}: {
  icon?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  compact?: boolean;
}) {
  return (
    <div className={cn("flex flex-col items-center text-center", compact ? "px-4 py-8" : "px-6 py-14", className)}>
      {icon && (
        <div className="mb-4 flex size-11 items-center justify-center rounded-full border border-line bg-canvas text-ink-3 [&_svg]:size-5">
          {icon}
        </div>
      )}
      <h3 className="text-[15px] font-semibold text-ink">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm leading-relaxed text-ink-2">{description}</p>}
      {action && <div className="mt-5 flex flex-wrap items-center justify-center gap-2">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-sunken", className)} />;
}

export function Progress({ value, max = 100, className, tone = "pine" }: { value: number; max?: number; className?: string; tone?: "pine" | "clay" | "no" | "yes" }) {
  const pct = max <= 0 ? 0 : Math.min(100, Math.max(0, (value / max) * 100));
  const color = { pine: "bg-pine-600", clay: "bg-clay-500", no: "bg-no", yes: "bg-yes" }[tone];
  return (
    <div className={cn("h-1.5 w-full overflow-hidden rounded-full bg-sunken", className)} role="progressbar" aria-valuenow={value} aria-valuemax={max}>
      <div className={cn("h-full rounded-full transition-[width] duration-500", color)} style={{ width: `${pct}%` }} />
    </div>
  );
}

export function StatusBadge({ status, className }: { status: InvitationStatus; className?: string }) {
  const meta = STATUS_META[status];
  return (
    <Badge tone={meta.tone} className={className}>
      <StatusDot status={status} />
      {meta.label}
    </Badge>
  );
}

export function StatusDot({ status, className }: { status: InvitationStatus; className?: string }) {
  const color = { yes: "bg-yes", no: "bg-no", maybe: "bg-maybe", pending: "bg-idle/60" }[status];
  return <span className={cn("inline-block size-1.5 shrink-0 rounded-full", color, className)} aria-hidden />;
}

export function Avatar({ name, className, tone = "neutral" }: { name: string; className?: string; tone?: "neutral" | "pine" | "clay" }) {
  const toneCls = { neutral: "bg-sunken text-ink-2", pine: "bg-pine-50 text-pine-700", clay: "bg-clay-50 text-clay-700" }[tone];
  return (
    <span
      className={cn("inline-flex size-8 shrink-0 select-none items-center justify-center rounded-full text-[11.5px] font-semibold tracking-wide", toneCls, className)}
      aria-hidden
    >
      {initials(name)}
    </span>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
  eyebrow?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between", className)}>
      <div className="min-w-0">
        {eyebrow && <div className="mb-1.5 text-xs font-medium uppercase tracking-[0.08em] text-ink-3">{eyebrow}</div>}
        <h1 className="font-display text-[28px] font-medium leading-tight text-ink sm:text-[32px]">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-2">{description}</p>}
      </div>
      {actions && <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function Kbd({ children }: { children: React.ReactNode }) {
  return <kbd className="rounded-xs border border-line-strong bg-surface px-1 font-sans text-[11px] text-ink-2 shadow-xs">{children}</kbd>;
}

export function Divider({ className }: { className?: string }) {
  return <div className={cn("h-px bg-line", className)} />;
}
