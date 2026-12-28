import type { EventType } from "@/lib/db/schema";
import { mediaUrl } from "@/lib/media-url";
import { cn } from "@/lib/utils";
import { EventTypeIcon } from "@/components/event-type-icon";

const PALETTES: Record<EventType, { bg: string; line: string; ink: string }> = {
  birthday: { bg: "#f3e5da", line: "#e7cdb9", ink: "#9a512e" },
  family_lunch: { bg: "#ece8d8", line: "#ddd6bd", ink: "#6d6630" },
  dinner: { bg: "#e9e0e4", line: "#d9c9d0", ink: "#6e4458" },
  wedding: { bg: "#efebe4", line: "#e0d8cc", ink: "#7d6a4f" },
  picnic: { bg: "#e3ebe2", line: "#cddbcb", ink: "#3f6c55" },
  party: { bg: "#e6e6ef", line: "#d3d3e3", ink: "#4d4f82" },
  business: { bg: "#e4e8ea", line: "#d0d7db", ink: "#3d5563" },
  custom: { bg: "#ede8e1", line: "#ddd5ca", ink: "#6e665c" },
};

/** Event cover: the uploaded image, or a calm generated pattern keyed to the event type. */
export function EventCover({
  type,
  mediaId,
  className,
  iconSize = "md",
  variant = "full",
}: {
  type: EventType;
  mediaId: string | null;
  className?: string;
  iconSize?: "sm" | "md" | "lg";
  variant?: "full" | "sm";
}) {
  const url = mediaUrl(mediaId, variant);
  if (url) {
    return (
      <div className={cn("relative overflow-hidden bg-sunken", className)}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt="" className="absolute inset-0 size-full object-cover" loading="lazy" />
      </div>
    );
  }
  const p = PALETTES[type];
  const size = { sm: "size-5", md: "size-7", lg: "size-10" }[iconSize];
  return (
    <div className={cn("relative overflow-hidden", className)} style={{ background: p.bg }}>
      <svg className="absolute inset-0 size-full" preserveAspectRatio="xMidYMid slice" viewBox="0 0 400 200" aria-hidden>
        <defs>
          <pattern id={`pat-${type}`} width="28" height="28" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
            <line x1="0" y1="0" x2="0" y2="28" stroke={p.line} strokeWidth="1.4" />
          </pattern>
        </defs>
        <rect width="400" height="200" fill={`url(#pat-${type})`} />
        <circle cx="330" cy="40" r="90" fill={p.bg} opacity="0.85" />
        <circle cx="330" cy="40" r="90" fill="none" stroke={p.line} strokeWidth="1.2" />
        <circle cx="330" cy="40" r="62" fill="none" stroke={p.line} strokeWidth="1" />
      </svg>
      <div className="absolute inset-0 flex items-center justify-center">
        <EventTypeIcon type={type} className={size} style={{ color: p.ink }} strokeWidth={1.4} />
      </div>
    </div>
  );
}
