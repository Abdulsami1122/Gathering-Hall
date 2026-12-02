"use client";

import { useState, useRef, useEffect, useMemo, useCallback } from "react";
import { createPortal } from "react-dom";
import {
  format,
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  isSameMonth,
  addMonths,
  subMonths,
  parseISO,
  isValid,
} from "date-fns";
import { CalendarDays, ChevronLeft, ChevronRight, X } from "lucide-react";
import { useScrollLock } from "@/hooks/use-scroll-lock";
import { getKarachiToday } from "@/lib/karachiDate";

export interface DateFilterValue {
  startDate?: string;
  endDate?: string;
}

interface DateRangeFilterProps {
  value: DateFilterValue;
  onChange: (next: DateFilterValue) => void;
  placeholder?: string;
  align?: "left" | "right";
  className?: string;
}

export function DateRangeFilter({
  value,
  onChange,
  placeholder = "Calendar",
  align = "right",
  className = "",
}: DateRangeFilterProps) {
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [mode, setMode] = useState<"single" | "range">(
    value.startDate && value.endDate && value.startDate !== value.endDate ? "range" : "single"
  );
  const [viewMonth, setViewMonth] = useState<Date>(() => {
    if (value.startDate) {
      const parsed = parseISO(value.startDate);
      if (isValid(parsed)) return parsed;
    }
    return new Date();
  });

  const [draftStart, setDraftStart] = useState<string>(value.startDate || "");
  const [draftEnd, setDraftEnd] = useState<string>(value.endDate || "");
  const [coords, setCoords] = useState<{ top: number; left: number }>({ top: 0, left: 0 });

  const triggerRef = useRef<HTMLDivElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  // Prevent background scrolling across body/html + dashboard <main> scroll container while open
  useScrollLock(open);

  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const mainEl = (triggerRef.current?.closest("main") ||
      document.querySelector("main")) as HTMLElement | null;
    if (!mainEl) return;

    const prevOverflow = mainEl.style.overflow;
    const prevOverflowY = mainEl.style.overflowY;
    mainEl.style.overflow = "hidden";
    mainEl.style.overflowY = "hidden";

    return () => {
      mainEl.style.overflow = prevOverflow;
      mainEl.style.overflowY = prevOverflowY;
    };
  }, [open]);

  // Sync draft state when external value changes or popover opens
  useEffect(() => {
    setDraftStart(value.startDate || "");
    setDraftEnd(value.endDate || "");
    if (value.startDate && value.endDate && value.startDate !== value.endDate) {
      setMode("range");
    }
    if (open && value.startDate) {
      const parsed = parseISO(value.startDate);
      if (isValid(parsed)) setViewMonth(parsed);
    }
  }, [value.startDate, value.endDate, open]);

  const updatePosition = useCallback(() => {
    if (!triggerRef.current || typeof window === "undefined") return;
    const rect = triggerRef.current.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const popW = Math.min(264, vw - 24);
    const popH = popoverRef.current?.offsetHeight || 305;
    const gap = 8;

    let left = align === "right" ? rect.right - popW : rect.left;
    if (left + popW > vw - 12) left = vw - popW - 12;
    if (left < 12) left = 12;

    let top = rect.bottom + gap;
    if (top + popH > vh - 12 && rect.top - popH - gap >= 12) {
      top = rect.top - popH - gap;
    } else if (top + popH > vh - 12) {
      top = Math.max(12, vh - popH - 12);
    }

    setCoords({ top, left });
  }, [align]);

  useEffect(() => {
    if (!open) return;
    updatePosition();
    const raf = requestAnimationFrame(updatePosition);

    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };

    window.addEventListener("resize", updatePosition);
    window.addEventListener("keydown", handleEsc);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [open, updatePosition]);

  const monthDays = useMemo(() => {
    const start = startOfWeek(startOfMonth(viewMonth), { weekStartsOn: 1 });
    const end = endOfWeek(endOfMonth(viewMonth), { weekStartsOn: 1 });
    return eachDayOfInterval({ start, end });
  }, [viewMonth]);

  const displayLabel = useMemo(() => {
    if (!value.startDate && !value.endDate) return placeholder;
    if (value.startDate && (!value.endDate || value.startDate === value.endDate)) {
      const d = parseISO(value.startDate);
      return isValid(d) ? format(d, "dd MMM yyyy") : value.startDate;
    }
    const s = value.startDate ? parseISO(value.startDate) : null;
    const e = value.endDate ? parseISO(value.endDate) : null;
    const sLabel = s && isValid(s) ? format(s, "dd MMM") : value.startDate || "...";
    const eLabel = e && isValid(e) ? format(e, "dd MMM yyyy") : value.endDate || "...";
    return `${sLabel} – ${eLabel}`;
  }, [value.startDate, value.endDate, placeholder]);

  const hasActiveFilter = Boolean(value.startDate || value.endDate);

  const handleClear = () => {
    setDraftStart("");
    setDraftEnd("");
    onChange({});
    setOpen(false);
  };

  const handleDayClick = (dateKey: string) => {
    if (mode === "single") {
      setDraftStart(dateKey);
      setDraftEnd(dateKey);
      onChange({ startDate: dateKey, endDate: dateKey });
      setOpen(false);
      return;
    }

    // Range selection: click start date (e.g., 1), then click end date (e.g., 30)
    if (!draftStart || (draftStart && draftEnd)) {
      setDraftStart(dateKey);
      setDraftEnd("");
      return;
    }

    if (dateKey < draftStart) {
      setDraftEnd(draftStart);
      setDraftStart(dateKey);
      onChange({ startDate: dateKey, endDate: draftStart });
    } else {
      setDraftEnd(dateKey);
      onChange({ startDate: draftStart, endDate: dateKey });
    }
    setOpen(false);
  };

  const todayKey = getKarachiToday();

  return (
    <div ref={triggerRef} className={`relative inline-flex items-center ${className}`}>
      {/* Trigger Pill */}
      <div
        className={`inline-flex items-center rounded-lg border transition shadow-2xs ${
          hasActiveFilter
            ? "border-[#1e382b] bg-[#eaf5ef] text-[#1e382b]"
            : "border-[#d6cec3] bg-white text-[#1f2421] hover:bg-[#faf7f2]"
        }`}
      >
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-semibold cursor-pointer"
          title="Select date or date range"
        >
          <CalendarDays className={`h-3.5 w-3.5 shrink-0 ${hasActiveFilter ? "text-[#1e382b]" : "text-[#7a6f60]"}`} />
          <span className="whitespace-nowrap">{displayLabel}</span>
        </button>

        {hasActiveFilter && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleClear();
            }}
            className="mr-1 rounded-full p-0.5 text-[#1e382b] hover:bg-[#1e382b]/15 transition cursor-pointer"
            title="Clear date"
            aria-label="Clear date"
          >
            <X className="h-3 w-3" />
          </button>
        )}
      </div>

      {/* Portal Backdrop + Calendar Popover (scroll locked, corner close button) */}
      {open &&
        mounted &&
        createPortal(
          <>
            {/* Scroll-blocking Backdrop */}
            <div
              onClick={() => setOpen(false)}
              onWheel={(e) => e.preventDefault()}
              onTouchMove={(e) => e.preventDefault()}
              className="fixed inset-0 z-[9998] bg-black/15 backdrop-blur-[1px]"
              aria-hidden="true"
            />

            {/* Calendar Card */}
            <div
              ref={popoverRef}
              onWheel={(e) => e.stopPropagation()}
              style={{ top: `${coords.top}px`, left: `${coords.left}px` }}
              className="fixed z-[9999] w-[264px] max-w-[calc(100vw-24px)] rounded-xl border border-[#e5ded4] bg-white p-3 shadow-2xl space-y-2.5"
            >
              {/* Header Bar: Single / Range toggle + Optional Reset + Corner Close (X) Button */}
              <div className="flex items-center justify-between gap-1.5">
                <div className="grid flex-1 grid-cols-2 gap-0.5 rounded-lg bg-[#ebe3d7] p-0.5 text-[11px] font-semibold">
                  <button
                    type="button"
                    onClick={() => setMode("single")}
                    className={`rounded-md py-1 transition cursor-pointer ${
                      mode === "single"
                        ? "bg-white text-[#1e382b] shadow-2xs font-bold"
                        : "text-[#6c726d] hover:text-[#1f2421]"
                    }`}
                  >
                    Single
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode("range")}
                    className={`rounded-md py-1 transition cursor-pointer ${
                      mode === "range"
                        ? "bg-white text-[#1e382b] shadow-2xs font-bold"
                        : "text-[#6c726d] hover:text-[#1f2421]"
                    }`}
                  >
                    Range
                  </button>
                </div>

                {(hasActiveFilter || (mode === "range" && draftStart && !draftEnd)) && (
                  <button
                    type="button"
                    onClick={handleClear}
                    className="shrink-0 rounded-md px-1.5 py-1 text-[10px] font-semibold text-rose-700 hover:bg-rose-50 transition cursor-pointer"
                    title="Clear date filter"
                  >
                    Reset
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="h-6 w-6 shrink-0 flex items-center justify-center rounded-md border border-[#e5ded4] bg-[#faf7f2] text-[#7a6f60] hover:bg-[#ebe3d7] hover:text-[#1f2421] transition cursor-pointer"
                  title="Close calendar"
                  aria-label="Close calendar"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Month Switcher */}
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setViewMonth(subMonths(viewMonth, 1))}
                  className="h-6 w-6 flex items-center justify-center rounded-md border border-[#d6cec3] bg-white hover:bg-[#faf7f2] text-[#1f2421] transition cursor-pointer"
                  aria-label="Previous month"
                >
                  <ChevronLeft className="h-3.5 w-3.5" />
                </button>
                <span className="font-serif text-xs sm:text-sm font-semibold text-[#1f2421]">
                  {format(viewMonth, "MMMM yyyy")}
                </span>
                <button
                  type="button"
                  onClick={() => setViewMonth(addMonths(viewMonth, 1))}
                  className="h-6 w-6 flex items-center justify-center rounded-md border border-[#d6cec3] bg-white hover:bg-[#faf7f2] text-[#1f2421] transition cursor-pointer"
                  aria-label="Next month"
                >
                  <ChevronRight className="h-3.5 w-3.5" />
                </button>
              </div>

              {/* Weekday Headers */}
              <div className="grid grid-cols-7 text-center text-[10px] font-bold text-[#7a6f60] select-none">
                <div>Mo</div>
                <div>Tu</div>
                <div>We</div>
                <div>Th</div>
                <div>Fr</div>
                <div>Sa</div>
                <div>Su</div>
              </div>

              {/* Calendar Grid */}
              <div className="grid grid-cols-7 gap-0.5 text-center">
                {monthDays.map((day, idx) => {
                  const dateKey = format(day, "yyyy-MM-dd");
                  const inMonth = isSameMonth(day, viewMonth);
                  const isStart = draftStart === dateKey;
                  const isEnd = draftEnd === dateKey;
                  const isInRange =
                    mode === "range" &&
                    draftStart &&
                    draftEnd &&
                    dateKey > draftStart &&
                    dateKey < draftEnd;
                  const isToday = dateKey === todayKey;

                  return (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => handleDayClick(dateKey)}
                      className={`h-7 rounded-md text-[11px] font-medium transition cursor-pointer flex items-center justify-center ${
                        !inMonth
                          ? "text-[#b8ad9e] hover:bg-[#faf7f2]"
                          : isStart || isEnd
                          ? "bg-[#1e382b] text-white font-bold shadow-2xs"
                          : isInRange
                          ? "bg-[#1e382b]/15 text-[#1e382b] font-semibold"
                          : isToday
                          ? "border border-[#c28e36] text-[#1f2421] font-bold hover:bg-[#faf7f2]"
                          : "text-[#1f2421] hover:bg-[#ebe3d7]/60"
                      }`}
                    >
                      {format(day, "d")}
                    </button>
                  );
                })}
              </div>

              {/* Tiny hint only during unfinished range pick */}
              {mode === "range" && draftStart && !draftEnd && (
                <p className="text-[10px] text-center font-medium text-[#1e382b] bg-[#eaf5ef] rounded-md py-1">
                  From {format(parseISO(draftStart), "dd MMM")} — pick end date
                </p>
              )}
            </div>
          </>,
          document.body
        )}
    </div>
  );
}
