/** Seating-plan document model. All lengths are centimetres; angles are degrees, clockwise. */

export type TableShape = "round" | "square" | "rect" | "banquet" | "oval" | "halfround";
export type ElementShape =
  | "dancefloor" | "stage" | "buffet" | "bar" | "entrance" | "door" | "window" | "kitchen"
  | "dj" | "wall" | "pillar" | "plant" | "cake" | "gifts" | "custom";
export type SeatSide = "around" | "top" | "right" | "bottom" | "left";
export type SeatStatus = "open" | "reserved" | "unavailable";

export interface SeatConfig {
  count?: number;
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
}

export interface Seat {
  id: string;
  side: SeatSide;
  index: number;
  locked: boolean;
  status: SeatStatus;
  note: string | null;
}

export interface PlanObject {
  id: string;
  kind: "table" | "element";
  shape: TableShape | ElementShape;
  label: string;
  number: number | null;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation: number;
  style: string;
  seatConfig: SeatConfig | null;
  locked: boolean;
  z: number;
  seats: Seat[];
}

export interface Room {
  width: number;
  height: number;
  gridSize: number;
  snap: boolean;
  showGrid: boolean;
}

export type RuleKind = "together" | "apart" | "table";

export interface SeatingRule {
  id: string;
  kind: RuleKind;
  attendeeId: string;
  otherAttendeeId: string | null;
  tableId: string | null;
}

export interface PlanDoc {
  room: Room;
  objects: PlanObject[];
  /** seatId → attendeeId */
  assignments: Record<string, string>;
  rules: SeatingRule[];
}

/** A person who can be seated (confirmed or tentative attendee). */
export interface SeatableGuest {
  id: string;
  name: string;
  invitationId: string;
  invitationName: string;
  status: "yes" | "maybe";
  isChild: boolean;
  isVip: boolean;
  groupId: string | null;
  groupName: string | null;
  groupColor: string | null;
  dietary: string[];
  allergies: string | null;
}

export const TABLE_STYLES = [
  { value: "linen", label: "Beli prt" },
  { value: "wood", label: "Les" },
  { value: "sage", label: "Žajbelj" },
  { value: "charcoal", label: "Oglje" },
] as const;

export const TABLE_SHAPES: { value: TableShape; label: string; short: string }[] = [
  { value: "round", label: "Okrogla miza", short: "Okrogla" },
  { value: "square", label: "Kvadratna miza", short: "Kvadratna" },
  { value: "rect", label: "Pravokotna miza", short: "Pravokotna" },
  { value: "banquet", label: "Dolga banketna miza", short: "Banketna" },
  { value: "oval", label: "Ovalna miza", short: "Ovalna" },
  { value: "halfround", label: "Polkrožna miza", short: "Polkrožna" },
];

export const ELEMENT_SHAPES: { value: ElementShape; label: string; wallMounted?: boolean }[] = [
  { value: "dancefloor", label: "Plesišče" },
  { value: "stage", label: "Oder" },
  { value: "buffet", label: "Švedska miza" },
  { value: "bar", label: "Šank" },
  { value: "dj", label: "DJ" },
  { value: "kitchen", label: "Kuhinja" },
  { value: "cake", label: "Torta" },
  { value: "gifts", label: "Darila" },
  { value: "entrance", label: "Vhod", wallMounted: true },
  { value: "door", label: "Vrata", wallMounted: true },
  { value: "window", label: "Okno", wallMounted: true },
  { value: "wall", label: "Stena" },
  { value: "pillar", label: "Steber" },
  { value: "plant", label: "Rastlina" },
  { value: "custom", label: "Lasten element" },
];

export function shapeLabel(shape: string) {
  return TABLE_SHAPES.find((s) => s.value === shape)?.label ?? ELEMENT_SHAPES.find((s) => s.value === shape)?.label ?? "Element";
}

export function isWallMounted(shape: string) {
  return shape === "entrance" || shape === "door" || shape === "window";
}
