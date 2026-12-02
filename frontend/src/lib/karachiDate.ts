"use client";

import { useEffect, useRef } from "react";

export const KARACHI_TIMEZONE = "Asia/Karachi";

const karachiDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: KARACHI_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

const karachiHeaderFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: KARACHI_TIMEZONE,
  weekday: "long",
  day: "numeric",
  month: "long",
  year: "numeric",
});

const karachiTimePartsFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: KARACHI_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
});

/**
 * Returns today's calendar date ("YYYY-MM-DD") strictly in Asia/Karachi timezone.
 */
export function getKarachiToday(date: Date = new Date()): string {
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
  return getKarachiToday(date).slice(0, 7);
}

/**
 * Formats a date as e.g. "Wednesday, 2 December 2026" in Asia/Karachi timezone.
 */
export function formatKarachiHeaderDate(date: Date = new Date()): string {
  return karachiHeaderFormatter.format(date).replace(",", ", ");
}

/**
 * Computes milliseconds remaining until next midnight in Asia/Karachi (+ 1s safety buffer).
 */
export function msUntilNextKarachiMidnight(now: Date = new Date()): number {
  const parts = karachiTimePartsFormatter.formatToParts(now);
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0) % 24;
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
  const second = Number(parts.find((p) => p.type === "second")?.value ?? 0);
  const elapsedMs = ((hour * 60 + minute) * 60 + second) * 1000 + now.getMilliseconds();
  const dayMs = 24 * 60 * 60 * 1000;
  return Math.max(1000, dayMs - elapsedMs + 1000);
}

/**
 * Watches Asia/Karachi calendar day transitions (midnight timer, window focus, visibility change)
 * and calls `onNewDay(newToday, prevToday)` whenever a new calendar day begins.
 */
export function useKarachiMidnightReset(
  onNewDay: (newToday: string, previousToday: string) => void
) {
  const activeDayRef = useRef<string>(getKarachiToday());
  const callbackRef = useRef(onNewDay);
  callbackRef.current = onNewDay;

  useEffect(() => {
    const checkRollover = () => {
      const currentDay = getKarachiToday();
      if (currentDay !== activeDayRef.current) {
        const prev = activeDayRef.current;
        activeDayRef.current = currentDay;
        callbackRef.current(currentDay, prev);
      }
    };

    let timeoutId: ReturnType<typeof setTimeout> | null = null;
    const scheduleNext = () => {
      const waitMs = Math.min(msUntilNextKarachiMidnight(), 60 * 60 * 1000);
      timeoutId = setTimeout(() => {
        checkRollover();
        scheduleNext();
      }, waitMs);
    };

    scheduleNext();
    const intervalId = setInterval(checkRollover, 30_000);
    window.addEventListener("focus", checkRollover);
    document.addEventListener("visibilitychange", checkRollover);

    return () => {
      if (timeoutId) clearTimeout(timeoutId);
      clearInterval(intervalId);
      window.removeEventListener("focus", checkRollover);
      document.removeEventListener("visibilitychange", checkRollover);
    };
  }, []);
}
