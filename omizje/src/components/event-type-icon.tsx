import { BriefcaseBusiness, Cake, Gem, PartyPopper, Soup, Sparkles, Trees, Wine, type LucideProps } from "lucide-react";
import type { EventType } from "@/lib/db/schema";

const ICONS: Record<EventType, React.ComponentType<LucideProps>> = {
  birthday: Cake,
  family_lunch: Soup,
  dinner: Wine,
  wedding: Gem,
  picnic: Trees,
  party: PartyPopper,
  business: BriefcaseBusiness,
  custom: Sparkles,
};

export function EventTypeIcon({ type, ...props }: { type: EventType } & LucideProps) {
  const Icon = ICONS[type] ?? Sparkles;
  return <Icon {...props} />;
}
