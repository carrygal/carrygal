import { z } from "zod";
import "./action";

const msg = {
  required: "To polje je obvezno.",
  tooLong: (n: number) => `Največ ${n} znakov.`,
  date: "Vnesite veljaven datum.",
  time: "Vnesite veljaven čas (npr. 18:30).",
  email: "Vnesite veljaven e-poštni naslov.",
};

export const requiredText = (max: number, min = 1) =>
  z
    .string()
    .trim()
    .min(min, { error: min > 1 ? `Vsaj ${min} znaki.` : msg.required })
    .max(max, { error: msg.tooLong(max) });

export const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, { error: msg.tooLong(max) })
    .transform((v) => (v === "" ? null : v));

export const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, { error: msg.date }).refine((v) => !Number.isNaN(Date.parse(v)), { error: msg.date });
export const optionalDate = z.union([z.literal("").transform(() => null), isoDate]);
export const optionalTime = z.union([
  z.literal("").transform(() => null),
  z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, { error: msg.time }),
]);
export const optionalEmail = z.union([
  z.literal("").transform(() => null),
  z.string().trim().toLowerCase().pipe(z.email({ error: msg.email })).pipe(z.string().max(200)),
]);
export const optionalPhone = z
  .string()
  .trim()
  .max(40, { error: msg.tooLong(40) })
  .refine((v) => v === "" || /^[+()\d\s/-]{5,}$/.test(v), { error: "Vnesite veljavno telefonsko številko." })
  .transform((v) => (v === "" ? null : v));

export const optionalInt = (min: number, max: number) =>
  z.union([
    z.literal("").transform(() => null),
    z.coerce
      .number({ error: "Vnesite število." })
      .int({ error: "Vnesite celo število." })
      .min(min, { error: `Najmanj ${min}.` })
      .max(max, { error: `Največ ${max}.` }),
  ]);

export const intIn = (min: number, max: number) =>
  z.coerce
    .number({ error: "Vnesite število." })
    .int({ error: "Vnesite celo število." })
    .min(min, { error: `Najmanj ${min}.` })
    .max(max, { error: `Največ ${max}.` });

export const eventTypeEnum = z.enum(["birthday", "family_lunch", "dinner", "wedding", "picnic", "party", "business", "custom"]);

export const eventSchema = z
  .object({
    title: requiredText(120, 2),
    type: eventTypeEnum,
    customTypeLabel: optionalText(60),
    date: isoDate,
    startTime: optionalTime,
    endTime: optionalTime,
    locationName: optionalText(160),
    address: optionalText(240),
    description: optionalText(5000),
    organizerName: requiredText(120),
    organizerPhone: optionalPhone,
    organizerEmail: optionalEmail,
    rsvpDeadline: optionalDate,
    capacity: optionalInt(1, 10000),
    allowPlusOnes: z.boolean(),
    defaultPlusOnes: intIn(0, 10),
    allowChildren: z.boolean(),
    collectDietary: z.boolean(),
    openRegistration: z.boolean(),
    coverMediaId: z.union([z.literal("").transform(() => null), z.uuid()]),
  })
  .superRefine((v, ctx) => {
    if (v.rsvpDeadline && v.rsvpDeadline > v.date) {
      ctx.addIssue({ code: "custom", path: ["rsvpDeadline"], message: "Rok za odgovor mora biti pred dnevom dogodka." });
    }
    if (v.endTime && !v.startTime) {
      ctx.addIssue({ code: "custom", path: ["startTime"], message: "Vnesite tudi začetek." });
    }
  });

export type EventInput = z.infer<typeof eventSchema>;

export const visibilitySchema = z.object({
  guestListVisibility: z.enum(["hidden", "count", "names"]),
  showContributions: z.boolean(),
  showClaimerNames: z.boolean(),
  seatingVisibility: z.enum(["hidden", "own", "full"]),
  showGallery: z.boolean(),
  guestsCanUpload: z.boolean(),
});

export const dietaryValues = ["vegetarian", "vegan", "pescetarian", "gluten_free", "lactose_free", "halal", "kosher"] as const;

export const attendeeInputSchema = z.object({
  id: z.union([z.literal("").transform(() => null), z.uuid()]).optional(),
  name: requiredText(120),
  isChild: z.boolean().default(false),
  attending: z.boolean().nullable().optional(),
  dietary: z.array(z.enum(dietaryValues)).max(dietaryValues.length).default([]),
  allergies: optionalText(300).optional(),
});

export const guestSchema = z.object({
  name: requiredText(120),
  email: optionalEmail,
  phone: optionalPhone,
  groupId: z.union([z.literal("").transform(() => null), z.uuid()]),
  isVip: z.boolean(),
  privateNote: optionalText(2000),
  maxExtraGuests: intIn(0, 20),
  status: z.enum(["pending", "yes", "no", "maybe"]),
});

export const contributionItemSchema = z.object({
  category: z.enum(["food", "drinks", "desserts", "snacks", "equipment", "other"]),
  name: requiredText(120),
  description: optionalText(1000),
  quantityLabel: optionalText(60),
  slots: intIn(1, 100),
  deadline: optionalDate,
  instructions: optionalText(1000),
  imageMediaId: z.union([z.literal("").transform(() => null), z.uuid()]),
});

export const announcementSchema = z.object({
  kind: z.enum(["info", "location_change", "time_change", "reminder", "instructions"]),
  title: requiredText(140),
  body: requiredText(5000),
  pinned: z.boolean(),
  notifyEmail: z.boolean(),
});

export const expenseSchema = z.object({
  title: requiredText(140),
  category: z.enum(["venue", "food", "decor", "music", "gifts", "transport", "other"]),
  amount: z.string().trim().min(1, { error: msg.required }),
  paid: z.boolean(),
  paidBy: optionalText(120),
  note: optionalText(1000),
  spentOn: optionalDate,
});
