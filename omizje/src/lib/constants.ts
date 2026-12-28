import type { AnnouncementKind, ContributionCategory, EventType, InvitationStatus } from "@/lib/db/schema";

export const APP_NAME = "Omizje";

export const EVENT_TYPES: { value: EventType; label: string }[] = [
  { value: "birthday", label: "Rojstni dan" },
  { value: "family_lunch", label: "Družinsko kosilo" },
  { value: "dinner", label: "Večerja" },
  { value: "wedding", label: "Poroka" },
  { value: "picnic", label: "Piknik" },
  { value: "party", label: "Zabava" },
  { value: "business", label: "Poslovni dogodek" },
  { value: "custom", label: "Drug dogodek" },
];

export function eventTypeLabel(type: EventType, custom?: string | null) {
  if (type === "custom" && custom) return custom;
  return EVENT_TYPES.find((t) => t.value === type)?.label ?? "Dogodek";
}

export const STATUS_META: Record<InvitationStatus, { label: string; short: string; tone: "yes" | "no" | "maybe" | "idle" }> = {
  yes: { label: "Prihaja", short: "Prihaja", tone: "yes" },
  no: { label: "Ne prihaja", short: "Ne prihaja", tone: "no" },
  maybe: { label: "Morda", short: "Morda", tone: "maybe" },
  pending: { label: "Brez odgovora", short: "Brez odgovora", tone: "idle" },
};

export const CONTRIBUTION_CATEGORIES: { value: ContributionCategory; label: string; plural: string }[] = [
  { value: "food", label: "Hrana", plural: "Hrana" },
  { value: "drinks", label: "Pijača", plural: "Pijača" },
  { value: "desserts", label: "Sladica", plural: "Sladice" },
  { value: "snacks", label: "Prigrizki", plural: "Prigrizki" },
  { value: "equipment", label: "Oprema", plural: "Oprema" },
  { value: "other", label: "Drugo", plural: "Drugo" },
];

export function categoryLabel(c: ContributionCategory) {
  return CONTRIBUTION_CATEGORIES.find((x) => x.value === c)?.label ?? "Drugo";
}

export const ANNOUNCEMENT_KINDS: { value: AnnouncementKind; label: string }[] = [
  { value: "info", label: "Obvestilo" },
  { value: "location_change", label: "Sprememba lokacije" },
  { value: "time_change", label: "Sprememba časa" },
  { value: "instructions", label: "Navodila" },
  { value: "reminder", label: "Opomnik" },
];

export function announcementKindLabel(k: AnnouncementKind) {
  return ANNOUNCEMENT_KINDS.find((x) => x.value === k)?.label ?? "Obvestilo";
}

export const DIETARY_OPTIONS: { value: string; label: string }[] = [
  { value: "vegetarian", label: "Vegetarijanska" },
  { value: "vegan", label: "Veganska" },
  { value: "pescetarian", label: "Pescetarijanska" },
  { value: "gluten_free", label: "Brez glutena" },
  { value: "lactose_free", label: "Brez laktoze" },
  { value: "halal", label: "Halal" },
  { value: "kosher", label: "Košer" },
];

export function dietaryLabel(v: string) {
  return DIETARY_OPTIONS.find((d) => d.value === v)?.label ?? v;
}

export const GROUP_COLORS: { value: string; label: string; dot: string; soft: string; text: string }[] = [
  { value: "stone", label: "Kamen", dot: "#8f877c", soft: "#efebe5", text: "#5f584f" },
  { value: "pine", label: "Bor", dot: "#3f6c55", soft: "#e3ede7", text: "#264637" },
  { value: "clay", label: "Glina", dot: "#b9663b", soft: "#f7e6dc", text: "#7b4125" },
  { value: "ochre", label: "Oker", dot: "#b88a2a", soft: "#f5ecd6", text: "#7a5a17" },
  { value: "sky", label: "Nebo", dot: "#4a7898", soft: "#e2ecf3", text: "#2c4d64" },
  { value: "plum", label: "Sliva", dot: "#83577a", soft: "#efe4ec", text: "#583a52" },
  { value: "rose", label: "Vrtnica", dot: "#b55565", soft: "#f6e3e6", text: "#7c3442" },
  { value: "olive", label: "Oliva", dot: "#72763a", soft: "#ecedda", text: "#4a4d24" },
];

export function groupColor(value: string | null | undefined) {
  return GROUP_COLORS.find((c) => c.value === value) ?? GROUP_COLORS[0];
}

export const EXPENSE_CATEGORIES: { value: string; label: string }[] = [
  { value: "venue", label: "Prostor" },
  { value: "food", label: "Hrana in pijača" },
  { value: "decor", label: "Dekoracija" },
  { value: "music", label: "Glasba in zabava" },
  { value: "gifts", label: "Darila" },
  { value: "transport", label: "Prevoz" },
  { value: "other", label: "Drugo" },
];

export function expenseCategoryLabel(v: string) {
  return EXPENSE_CATEGORIES.find((c) => c.value === v)?.label ?? "Drugo";
}
