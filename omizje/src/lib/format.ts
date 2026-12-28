/**
 * Slovenian formatting helpers. Dates are stored as ISO `YYYY-MM-DD` strings and times as
 * `HH:MM[:SS]`, so formatting is deterministic and independent of the server timezone.
 */

const MONTHS_GENITIVE = [
  "januarja", "februarja", "marca", "aprila", "maja", "junija",
  "julija", "avgusta", "septembra", "oktobra", "novembra", "decembra",
];
const MONTHS_SHORT = ["jan.", "feb.", "mar.", "apr.", "maj", "jun.", "jul.", "avg.", "sep.", "okt.", "nov.", "dec."];
const WEEKDAYS = ["nedelja", "ponedeljek", "torek", "sreda", "četrtek", "petek", "sobota"];
const WEEKDAYS_SHORT = ["ned.", "pon.", "tor.", "sre.", "čet.", "pet.", "sob."];

export const APP_TIMEZONE = "Europe/Ljubljana";

function parseIsoDate(iso: string) {
  const [y, m, d] = iso.split("-").map(Number);
  return { y, m, d, weekday: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}

/** "sobota, 14. junija 2027" */
export function formatDateLong(iso: string) {
  const { y, m, d, weekday } = parseIsoDate(iso);
  return `${WEEKDAYS[weekday]}, ${d}. ${MONTHS_GENITIVE[m - 1]} ${y}`;
}

/** "14. junija 2027" */
export function formatDate(iso: string) {
  const { y, m, d } = parseIsoDate(iso);
  return `${d}. ${MONTHS_GENITIVE[m - 1]} ${y}`;
}

/** "sob., 14. jun." */
export function formatDateShort(iso: string, withWeekday = true) {
  const { m, d, weekday } = parseIsoDate(iso);
  return `${withWeekday ? WEEKDAYS_SHORT[weekday] + ", " : ""}${d}. ${MONTHS_SHORT[m - 1]}`;
}

export function dateParts(iso: string) {
  const { y, m, d, weekday } = parseIsoDate(iso);
  return { day: d, month: MONTHS_SHORT[m - 1].replace(".", ""), year: y, weekday: WEEKDAYS_SHORT[weekday] };
}

/** "18.00" – Slovenian orthography uses a full stop between hours and minutes. */
export function formatTime(t: string | null | undefined) {
  if (!t) return "";
  const [h, min] = t.split(":");
  return `${Number(h)}.${min}`;
}

export function formatTimeRange(start: string | null, end: string | null) {
  if (!start) return "";
  return end ? `${formatTime(start)}–${formatTime(end)}` : `ob ${formatTime(start)}`;
}

/** Today's date in the app timezone as YYYY-MM-DD. */
export function todayIso(tz = APP_TIMEZONE) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return parts; // en-CA already formats as YYYY-MM-DD
}

export function daysUntil(iso: string, tz = APP_TIMEZONE) {
  const today = parseIsoDate(todayIso(tz));
  const target = parseIsoDate(iso);
  const a = Date.UTC(today.y, today.m - 1, today.d);
  const b = Date.UTC(target.y, target.m - 1, target.d);
  return Math.round((b - a) / 86_400_000);
}

export function formatCountdown(iso: string) {
  const n = daysUntil(iso);
  if (n === 0) return "danes";
  if (n === 1) return "jutri";
  if (n === -1) return "včeraj";
  if (n > 0) return `čez ${n} ${plural(n, ["dan", "dneva", "dni", "dni"])}`;
  const m = -n;
  return `pred ${m} ${plural(m, ["dnevom", "dnevoma", "dnevi", "dnevi"])}`;
}

const rtf = new Intl.RelativeTimeFormat("sl", { numeric: "auto" });

export function formatRelative(date: Date | string) {
  const d = typeof date === "string" ? new Date(date) : date;
  const diff = (d.getTime() - Date.now()) / 1000;
  const abs = Math.abs(diff);
  if (abs < 45) return "pravkar";
  if (abs < 3600) return rtf.format(Math.round(diff / 60), "minute");
  if (abs < 86400) return rtf.format(Math.round(diff / 3600), "hour");
  if (abs < 86400 * 7) return rtf.format(Math.round(diff / 86400), "day");
  return formatDateTime(d);
}

export function formatDateTime(d: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: APP_TIMEZONE, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).formatToParts(d);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return `${Number(get("day"))}. ${MONTHS_SHORT[Number(get("month")) - 1]} ${get("year")}, ${Number(get("hour"))}.${get("minute")}`;
}

const pluralRules = new Intl.PluralRules("sl");

/**
 * Slovenian has four plural forms: [one, two, few, other] – e.g. ["gost", "gosta", "gostje", "gostov"].
 */
export function plural(n: number, forms: [string, string, string, string]) {
  const rule = pluralRules.select(n);
  const idx = rule === "one" ? 0 : rule === "two" ? 1 : rule === "few" ? 2 : 3;
  return forms[idx];
}

export function countLabel(n: number, forms: [string, string, string, string]) {
  return `${n} ${plural(n, forms)}`;
}

export const PEOPLE: [string, string, string, string] = ["oseba", "osebi", "osebe", "oseb"];
export const GUESTS: [string, string, string, string] = ["gost", "gosta", "gostje", "gostov"];
export const INVITATIONS: [string, string, string, string] = ["vabilo", "vabili", "vabila", "vabil"];
export const SEATS: [string, string, string, string] = ["sedež", "sedeža", "sedeži", "sedežev"];
export const TABLES: [string, string, string, string] = ["miza", "mizi", "mize", "miz"];

const money = new Intl.NumberFormat("sl-SI", { style: "currency", currency: "EUR" });
export function formatMoney(cents: number, currency = "EUR") {
  if (currency === "EUR") return money.format(cents / 100);
  return new Intl.NumberFormat("sl-SI", { style: "currency", currency }).format(cents / 100);
}

/** Parses "12,50" / "12.50" / "1.234,50" into cents. Returns null if invalid. */
export function parseMoneyToCents(input: string): number | null {
  const s = input.trim().replace(/\s|€/g, "");
  if (!s) return null;
  let normalized = s;
  if (s.includes(",")) normalized = s.replace(/\./g, "").replace(",", ".");
  // "1.500" or "12.500.000" use dots as thousands separators (Slovenian notation).
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) normalized = s.replace(/\./g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  return Math.round(Number(normalized) * 100);
}

export function centsToInput(cents: number | null | undefined) {
  if (cents == null) return "";
  return (cents / 100).toFixed(2).replace(".", ",");
}
