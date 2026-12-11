export type BookingEventType =
  | "BARAT"
  | "WALIMA"
  | "MEHNDI"
  | "ENGAGEMENT"
  | "PARTY"
  | "CORPORATE"
  | "OTHER";

export const BOOKING_EVENT_TYPES: ReadonlyArray<{
  value: BookingEventType;
  label: string;
}> = [
  { value: "BARAT", label: "Barat" },
  { value: "WALIMA", label: "Walima" },
  { value: "MEHNDI", label: "Mehndi" },
  { value: "ENGAGEMENT", label: "Engagement" },
  { value: "PARTY", label: "Party" },
  { value: "CORPORATE", label: "Corporate / Meeting" },
  { value: "OTHER", label: "Other Event" },
];

const EVENT_TYPE_LABEL_MAP: Record<string, string> = BOOKING_EVENT_TYPES.reduce(
  (acc, item) => {
    acc[item.value] = item.label;
    return acc;
  },
  {} as Record<string, string>
);

export function formatEventTypeLabel(eventType?: string | null): string {
  if (!eventType) return "Event";
  const key = eventType.trim().toUpperCase();
  return EVENT_TYPE_LABEL_MAP[key] || eventType;
}
