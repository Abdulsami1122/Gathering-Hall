import { EventType } from "@prisma/client";
import { prisma } from "../config/prisma.js";

export const ALL_EVENT_TYPES = [
  "BARAT",
  "WALIMA",
  "MEHNDI",
  "ENGAGEMENT",
  "PARTY",
  "CORPORATE",
  "OTHER",
] as const;

export type AppEventType = (typeof ALL_EVENT_TYPES)[number];

const NATIVE_PRISMA_EVENT_TYPES = new Set<string>(["BARAT", "WALIMA", "MEHNDI", "OTHER"]);

let eventSchemaReady = false;
let eventSchemaPromise: Promise<void> | null = null;

export async function ensureEventTypeSchema(): Promise<void> {
  if (eventSchemaReady) return;
  if (eventSchemaPromise) return eventSchemaPromise;

  eventSchemaPromise = (async () => {
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "bookings"
      ADD COLUMN IF NOT EXISTS "eventTypeLabel" TEXT
    `);
    eventSchemaReady = true;
  })();

  try {
    await eventSchemaPromise;
  } catch (err) {
    eventSchemaPromise = null;
    throw err;
  }
}

export function toPrismaEventType(val?: string | null): EventType {
  if (val && NATIVE_PRISMA_EVENT_TYPES.has(val)) {
    return val as EventType;
  }
  return EventType.OTHER;
}

export async function saveEventTypeLabel(bookingId: string, eventType?: string | null): Promise<void> {
  if (!eventType) return;
  await ensureEventTypeSchema();
  await prisma.$executeRaw`
    UPDATE "bookings"
    SET "eventTypeLabel" = ${eventType}
    WHERE "id" = ${bookingId}
  `;
}

export async function getEventTypeLabelsByBookingIds(
  bookingIds: string[]
): Promise<Record<string, string>> {
  if (!bookingIds || bookingIds.length === 0) return {};
  await ensureEventTypeSchema();
  const rows = await prisma.$queryRaw<{ id: string; eventTypeLabel: string | null }[]>`
    SELECT "id", "eventTypeLabel"
    FROM "bookings"
    WHERE "id" = ANY(${bookingIds}::text[])
      AND "eventTypeLabel" IS NOT NULL
  `;
  const map: Record<string, string> = {};
  for (const row of rows) {
    if (row.eventTypeLabel) {
      map[row.id] = row.eventTypeLabel;
    }
  }
  return map;
}
