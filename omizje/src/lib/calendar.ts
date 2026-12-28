/** Converts a wall-clock time in `tz` to a UTC Date (handles DST correctly). */
export function zonedToUtc(dateIso: string, time: string, tz = "Europe/Ljubljana") {
  const [y, m, d] = dateIso.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const offsetAt = (ts: number) => {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit",
    }).formatToParts(new Date(ts));
    const get = (t: string) => Number(parts.find((p) => p.type === t)?.value);
    const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
    return asUtc - ts;
  };
  let ts = guess - offsetAt(guess);
  ts = guess - offsetAt(ts);
  return new Date(ts);
}

function icsStamp(d: Date) {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

function icsDate(dateIso: string) {
  return dateIso.replace(/-/g, "");
}

function nextDay(dateIso: string) {
  const [y, m, d] = dateIso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

function escapeIcs(s: string) {
  return s.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}

function fold(line: string) {
  const out: string[] = [];
  let rest = line;
  while (Buffer.byteLength(rest, "utf8") > 73) {
    let cut = 73;
    while (Buffer.byteLength(rest.slice(0, cut), "utf8") > 73) cut--;
    out.push(rest.slice(0, cut));
    rest = " " + rest.slice(cut);
  }
  out.push(rest);
  return out.join("\r\n");
}

export type CalendarEvent = {
  uid: string;
  title: string;
  date: string;
  startTime: string | null;
  endTime: string | null;
  location: string | null;
  description: string | null;
  url: string;
};

function timeRange(e: CalendarEvent) {
  if (!e.startTime) return null;
  const start = zonedToUtc(e.date, e.startTime);
  let end: Date;
  if (e.endTime) {
    end = zonedToUtc(e.date, e.endTime);
    if (end <= start) end = zonedToUtc(nextDay(e.date), e.endTime); // ends after midnight
  } else end = new Date(start.getTime() + 3 * 3600_000);
  return { start, end };
}

export function buildIcs(e: CalendarEvent) {
  const range = timeRange(e);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Omizje//SL",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${e.uid}`,
    `DTSTAMP:${icsStamp(new Date())}`,
    ...(range
      ? [`DTSTART:${icsStamp(range.start)}`, `DTEND:${icsStamp(range.end)}`]
      : [`DTSTART;VALUE=DATE:${icsDate(e.date)}`, `DTEND;VALUE=DATE:${icsDate(nextDay(e.date))}`]),
    `SUMMARY:${escapeIcs(e.title)}`,
    ...(e.location ? [`LOCATION:${escapeIcs(e.location)}`] : []),
    `DESCRIPTION:${escapeIcs([e.description ?? "", `Vabilo: ${e.url}`].filter(Boolean).join("\n\n"))}`,
    `URL:${e.url}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ];
  return lines.map(fold).join("\r\n") + "\r\n";
}

export function googleCalendarUrl(e: CalendarEvent) {
  const range = timeRange(e);
  const dates = range ? `${icsStamp(range.start)}/${icsStamp(range.end)}` : `${icsDate(e.date)}/${icsDate(nextDay(e.date))}`;
  const p = new URLSearchParams({ action: "TEMPLATE", text: e.title, dates, details: `${e.description ?? ""}\n\nVabilo: ${e.url}`.trim() });
  if (e.location) p.set("location", e.location);
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

export function mapsUrl(locationName: string | null, address: string | null) {
  const q = [locationName, address].filter(Boolean).join(", ");
  return q ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(q)}` : null;
}
