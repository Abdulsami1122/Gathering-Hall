export const KARACHI_TIMEZONE = "Asia/Karachi";
export const KARACHI_UTC_OFFSET = "+05:00";

const karachiDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: KARACHI_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/**
 * Returns calendar date string "YYYY-MM-DD" in Asia/Karachi timezone.
 */
export function getKarachiDateString(date: Date = new Date()): string {
  const parts = karachiDateFormatter.formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

/**
 * Returns "YYYY-MM" in Asia/Karachi timezone.
 */
export function getKarachiYearMonth(date: Date = new Date()): string {
  return getKarachiDateString(date).slice(0, 7);
}

/**
 * Returns numeric year, 1-indexed month, day, "YYYY-MM-DD", and "YYYY-MM" in Asia/Karachi.
 */
export function getKarachiDateParts(date: Date = new Date()) {
  const dateStr = getKarachiDateString(date);
  const [y, m, d] = dateStr.split("-").map(Number);
  return {
    year: y,
    month: m,
    day: d,
    dateStr,
    yearMonth: dateStr.slice(0, 7),
  };
}

/**
 * Validates a calendar "YYYY-MM-DD" string (checks calendar validity such as Feb 28/29).
 */
export function isValidDateString(value?: string | null): value is string {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [y, m, d] = value.split("-").map(Number);
  const check = new Date(Date.UTC(y, m - 1, d));
  return (
    check.getUTCFullYear() === y &&
    check.getUTCMonth() === m - 1 &&
    check.getUTCDate() === d
  );
}

/**
 * Converts a "YYYY-MM-DD" string into the exact UTC instant for 00:00:00.000 Asia/Karachi (+05:00).
 */
export function karachiStartOfDay(dateStr: string): Date | undefined {
  if (!isValidDateString(dateStr)) return undefined;
  const parsed = new Date(`${dateStr}T00:00:00.000${KARACHI_UTC_OFFSET}`);
  return isNaN(parsed.getTime()) ? undefined : parsed;
}

/**
 * Converts a "YYYY-MM-DD" string into the exact UTC instant for 23:59:59.999 Asia/Karachi (+05:00).
 */
export function karachiEndOfDay(dateStr: string): Date | undefined {
  if (!isValidDateString(dateStr)) return undefined;
  const parsed = new Date(`${dateStr}T23:59:59.999${KARACHI_UTC_OFFSET}`);
  return isNaN(parsed.getTime()) ? undefined : parsed;
}

/**
 * Parses a payment date input into a Date anchored cleanly in Asia/Karachi.
 * Plain "YYYY-MM-DD" strings use 12:00:00+05:00 so the date matches in PKT and UTC.
 */
export function parseKarachiPaymentDate(input?: Date | string | null): Date {
  if (!input) return new Date();
  if (input instanceof Date) {
    return isNaN(input.getTime()) ? new Date() : input;
  }
  const trimmed = String(input).trim();
  if (!trimmed) return new Date();
  if (isValidDateString(trimmed)) {
    return new Date(`${trimmed}T12:00:00.000${KARACHI_UTC_OFFSET}`);
  }
  const parsed = new Date(trimmed);
  return isNaN(parsed.getTime()) ? new Date() : parsed;
}
