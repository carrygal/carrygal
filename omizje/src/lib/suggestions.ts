import type { ContributionCategory, EventType } from "@/lib/db/schema";

export type SuggestedItem = {
  key: string;
  category: ContributionCategory;
  name: string;
  slots: number;
  quantityLabel?: string;
  description?: string;
};

const s = (key: string, category: ContributionCategory, name: string, slots = 1, quantityLabel?: string, description?: string): SuggestedItem => ({
  key,
  category,
  name,
  slots,
  quantityLabel,
  description,
});

/** Starting points for the "Kdo kaj prinese" list; the organizer picks which to add. */
export const SUGGESTED_ITEMS: Record<EventType, SuggestedItem[]> = {
  birthday: [
    s("cake", "desserts", "Torta", 1, "za vse goste"),
    s("pastry", "desserts", "Domače pecivo", 3, "en pladenj"),
    s("salty", "snacks", "Slani prigrizki", 2, "skleda"),
    s("fruit", "snacks", "Sadje", 1, "pladenj"),
    s("juice", "drinks", "Sokovi in voda", 2, "6 litrov"),
    s("wine", "drinks", "Vino", 2, "2 steklenici"),
    s("deco", "equipment", "Okraski in baloni", 1),
    s("speaker", "equipment", "Zvočnik", 1),
  ],
  family_lunch: [
    s("soup", "food", "Juha", 1, "za vse"),
    s("main", "food", "Glavna jed", 1, "za vse"),
    s("salad", "food", "Solata", 2, "velika skleda"),
    s("bread", "food", "Kruh", 1, "2 hlebca"),
    s("dessert", "desserts", "Sladica", 2),
    s("wine", "drinks", "Vino", 2, "2 steklenici"),
    s("water", "drinks", "Mineralna voda", 1, "6 steklenic"),
  ],
  dinner: [
    s("starter", "food", "Predjed", 1),
    s("salad", "food", "Solata", 1),
    s("side", "food", "Priloga", 1),
    s("bread", "food", "Kruh", 1),
    s("dessert", "desserts", "Sladica", 1),
    s("wine", "drinks", "Vino", 3, "1 steklenica"),
    s("water", "drinks", "Voda", 1, "6 steklenic"),
  ],
  wedding: [
    s("sweet", "desserts", "Pecivo za sladko mizo", 10, "en pladenj", "Domače pecivo je najlepše darilo sladki mizi."),
    s("setup", "other", "Pomoč pri postavitvi", 4, "dopoldne na dan poroke"),
    s("cleanup", "other", "Pomoč pri pospravljanju", 4, "naslednji dan"),
    s("flowers", "equipment", "Cvetje za mize", 2),
    s("guestbook", "equipment", "Knjiga gostov in pisala", 1),
  ],
  picnic: [
    s("grill", "equipment", "Žar in oglje", 1),
    s("meat", "food", "Meso za žar", 3, "za 5 oseb"),
    s("veggie", "food", "Zelenjava za žar", 1),
    s("salad", "food", "Solata", 2, "skleda"),
    s("bread", "food", "Kruh", 1),
    s("drinks", "drinks", "Pijača", 3, "6 litrov"),
    s("ice", "drinks", "Led in hladilna torba", 1),
    s("blankets", "equipment", "Odeje", 3),
    s("plates", "equipment", "Krožniki in pribor", 1, "za vse"),
    s("games", "equipment", "Žoga in igre", 1),
  ],
  party: [
    s("chips", "snacks", "Čips in prigrizki", 3, "2 vrečki"),
    s("dips", "snacks", "Namazi", 2),
    s("beer", "drinks", "Pivo", 3, "zaboj"),
    s("soft", "drinks", "Brezalkoholna pijača", 2, "6 litrov"),
    s("ice", "drinks", "Led", 1, "2 vrečki"),
    s("cups", "equipment", "Kozarci", 1, "za vse"),
    s("speaker", "equipment", "Zvočnik", 1),
    s("lights", "equipment", "Lučke", 1),
  ],
  business: [
    s("coffee", "drinks", "Kava in čaj", 1),
    s("pastry", "desserts", "Pecivo", 2),
    s("fruit", "snacks", "Sadje", 1),
    s("projector", "equipment", "Projektor in kabli", 1),
    s("name-tags", "equipment", "Priponke z imeni", 1),
  ],
  custom: [
    s("food", "food", "Hrana", 2),
    s("dessert", "desserts", "Sladica", 2),
    s("snacks", "snacks", "Prigrizki", 2),
    s("drinks", "drinks", "Pijača", 2),
    s("help", "other", "Pomoč pri pripravi", 2),
  ],
};
