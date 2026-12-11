"use client";

import { useState, useMemo, useEffect, useRef } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  format,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  eachDayOfInterval,
  isSameMonth,
  addMonths,
  subMonths,
  addWeeks,
  subWeeks,
  parseISO,
  isValid,
} from "date-fns";
import { hallApi, Hall, ensureOwnerHall, HALL_QUERY_KEYS } from "@/services/api/hall.api";
import { bookingApi, CalendarAvailabilityEvent } from "@/services/api/booking.api";
import { notifyTrialExpired } from "@/lib/trial";
import { Modal } from "@/components/ui/modal";
import { BOOKING_EVENT_TYPES, formatEventTypeLabel } from "@/lib/event-types";
import { useAuth, getSessionHoursLabel } from "@/context/auth-context";
import { PermissionGuard } from "@/components/auth/permission-guard";
import { STAFF_PERMISSIONS } from "@/lib/permissions";
import { getKarachiToday } from "@/lib/karachiDate";
import {
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  X,
  AlertCircle,
  SunMedium,
  Moon,
  Search,
  CheckCircle2,
  Clock,
  ArrowRight,
  Sparkles,
  User,
  Phone,
  Mail,
  MapPin,
  Eye,
  Printer,
  Building2,
  ExternalLink,
  Unlock,
} from "lucide-react";

type CalendarViewMode = "month" | "week" | "agenda";
type SessionType = "DAY" | "NIGHT";

/**
 * Robust date parser for natural language and date strings:
 * - Day numbers (e.g. "13" -> 13th of current month)
 * - "today", "tomorrow"
 * - "2027-01-13" (ISO)
 * - "13/01/2027" or "13-01-2027"
 * - "13/1" or "13-1"
 * - "13 Jan", "13 January 2027", "Jan 13 2027", "13 Jan 2027"
 */
function parseSearchDate(query: string, referenceDate: Date): Date | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;

  // 1. Relative keywords
  if (q === "today") return new Date();
  if (q === "tomorrow") {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return d;
  }

  // 2. Single day number (1 - 31): assume current visible month & year
  if (/^\d{1,2}$/.test(q)) {
    const day = parseInt(q, 10);
    if (day >= 1 && day <= 31) {
      const year = referenceDate.getFullYear();
      const month = referenceDate.getMonth();
      const d = new Date(year, month, day);
      if (isValid(d) && d.getDate() === day) return d;
    }
  }

  // 3. ISO format: YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(q)) {
    const d = parseISO(q);
    if (isValid(d)) return d;
  }

  // 4. DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = q.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    const day = parseInt(dmyMatch[1], 10);
    const month = parseInt(dmyMatch[2], 10) - 1;
    const year = parseInt(dmyMatch[3], 10);
    const d = new Date(year, month, day);
    if (isValid(d) && d.getDate() === day && d.getMonth() === month) return d;
  }

  // 5. DD/MM or DD-MM
  const dmMatch = q.match(/^(\d{1,2})[\/\-](\d{1,2})$/);
  if (dmMatch) {
    const day = parseInt(dmMatch[1], 10);
    const month = parseInt(dmMatch[2], 10) - 1;
    const year = referenceDate.getFullYear();
    const d = new Date(year, month, day);
    if (isValid(d) && d.getDate() === day && d.getMonth() === month) return d;
  }

  // 6. Text-based: e.g. "13 Jan", "13 January 2027", "Jan 13 2027", "13 Jan 2027"
  const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
  const tokens = q.replace(/,/g, " ").split(/\s+/).filter(Boolean);
  let foundMonth: number = -1;
  let foundDay: number = -1;
  let foundYear: number = referenceDate.getFullYear();

  for (const token of tokens) {
    const mIdx = months.findIndex((m) => token.startsWith(m));
    if (mIdx !== -1) {
      foundMonth = mIdx;
      continue;
    }
    const num = parseInt(token, 10);
    if (!isNaN(num)) {
      if (num >= 1900 && num <= 2100) {
        foundYear = num;
      } else if (num >= 1 && num <= 31 && foundDay === -1) {
        foundDay = num;
      }
    }
  }

  if (foundMonth !== -1 && foundDay !== -1) {
    const d = new Date(foundYear, foundMonth, foundDay);
    if (isValid(d) && d.getDate() === foundDay && d.getMonth() === foundMonth) return d;
  }

  // 7. Fallback to native Date.parse
  const parsedTimestamp = Date.parse(q);
  if (!isNaN(parsedTimestamp)) {
    const d = new Date(parsedTimestamp);
    if (isValid(d)) return d;
  }

  return null;
}

export default function AvailabilityCalendarPage() {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { sessionSettings, brandSettings, hasPermission, isReadOnly } = useAuth();
  const canManageCalendar = hasPermission(STAFF_PERMISSIONS.MANAGE_CALENDAR);
  const canManageBookings = hasPermission(STAFF_PERMISSIONS.MANAGE_BOOKINGS);
  const canPrintVoucher = hasPermission([
    STAFF_PERMISSIONS.VIEW_PAYMENT_HISTORY,
    STAFF_PERMISSIONS.MANAGE_BOOKINGS,
  ]);

  // Calendar Date: Checks url ?date= or defaults to current date so all recent bookings are immediately visible
  const requestedDateParam = searchParams.get("date");
  const initialCalendarDate = useMemo(() => {
    if (requestedDateParam) {
      try {
        const parsed = parseISO(requestedDateParam);
        if (isValid(parsed)) return parsed;
      } catch {}
    }
    return new Date();
  }, [requestedDateParam]);

  const [currentDate, setCurrentDate] = useState<Date>(initialCalendarDate);
  const [viewMode, setViewMode] = useState<CalendarViewMode>("month");
  const [activeSession, setActiveSession] = useState<SessionType>("DAY");

  // Selected date key
  const [selectedDateKey, setSelectedDateKey] = useState<string>(
    requestedDateParam || format(initialCalendarDate, "yyyy-MM-dd")
  );

  // Search & Date Availability Checker State
  const [searchQuery, setSearchQuery] = useState("");
  const [searchDropdownOpen, setSearchDropdownOpen] = useState(false);
  const searchContainerRef = useRef<HTMLDivElement>(null);

  // Customer & Booking Details Modal State (Opened when clicking a booked session)
  const [viewBookingEvent, setViewBookingEvent] = useState<CalendarAvailabilityEvent | null>(null);

  // Booking Modal State
  const [bookingModalOpen, setBookingModalOpen] = useState(false);
  const [bookingForm, setBookingForm] = useState<{
    hallId: string;
    customerName: string;
    customerPhone: string;
    customerEmail: string;
    customerAddress: string;
    eventDate: string;
    session: SessionType;
    eventType: string;
    status: "HOLD" | "CONFIRMED";
    totalAmount: number | "";
    advanceAmount: number | "";
    notes: string;
  }>({
    hallId: "",
    customerName: "",
    customerPhone: "",
    customerEmail: "",
    customerAddress: "",
    eventDate: getKarachiToday(),
    session: "DAY" as SessionType,
    eventType: "BARAT",
    status: "CONFIRMED" as "HOLD" | "CONFIRMED",
    totalAmount: 150000,
    advanceAmount: 30000,
    notes: "",
  });
  const [bookingError, setBookingError] = useState<string | null>(null);


  // Block Date Modal State
  const [blockModalOpen, setBlockModalOpen] = useState(false);
  const [blockForm, setBlockForm] = useState({
    hallId: "",
    date: getKarachiToday(),
    session: "BOTH" as "DAY" | "NIGHT" | "BOTH",
    reason: "Hall Maintenance",
  });
  const [blockError, setBlockError] = useState<string | null>(null);

  // Fetch Owner's Halls (Active Only)
  const { data: hallsData } = useQuery({
    queryKey: ["owner-halls-calendar"],
    queryFn: async () => {
      const res = await hallApi.getAll();
      const allHalls = (res as any)?.halls || [];
      const activeOnly = allHalls.filter((h: any) => h.status === "APPROVED");
      return activeOnly as Hall[];
    },
  });

  // Single Hall Identity
  const singleHall = hallsData?.[0] || null;
  const hallDisplayName = brandSettings.hallName || singleHall?.name || "Chamkani Hall";
  const activeHallId = singleHall?.id || "ALL";

  useEffect(() => {
    if (singleHall?.id) {
      setBookingForm((prev) => ({ ...prev, hallId: singleHall.id }));
      setBlockForm((prev) => ({ ...prev, hallId: singleHall.id }));
    }
  }, [singleHall]);

  // Fetch Availability for Selected Hall
  const { data: availabilityData } = useQuery({
    queryKey: ["hall-availability", activeHallId],
    queryFn: async () => {
      if (!activeHallId) return null;
      const res = await bookingApi.getAvailability(activeHallId);
      return res as unknown as { hall: Hall; events: CalendarAvailabilityEvent[] };
    },
    enabled: canManageCalendar && !!activeHallId,
    staleTime: 0,
    refetchOnMount: "always",
    refetchOnWindowFocus: true,
  });

  // Fetch full booking details when owner clicks a booked session
  const { data: fullBookingData } = useQuery({
    queryKey: ["calendar-booking-detail", viewBookingEvent?.id],
    queryFn: async () => {
      if (!viewBookingEvent?.id || viewBookingEvent.status === "BLOCKED") return null;
      const targetId = viewBookingEvent.realId || viewBookingEvent.id;
      try {
        const res = await bookingApi.getById(targetId);
        return res?.booking || null;
      } catch {
        return null;
      }
    },
    enabled: !!viewBookingEvent?.id && viewBookingEvent.status !== "BLOCKED",
  });

  // Map of date string "YYYY-MM-DD" -> { DAY?: event, NIGHT?: event, dayEvents: event[], nightEvents: event[], allEvents: event[] }
  const availabilityMap = useMemo(() => {
    const map = new Map<
      string,
      {
        DAY?: CalendarAvailabilityEvent;
        NIGHT?: CalendarAvailabilityEvent;
        dayEvents: CalendarAvailabilityEvent[];
        nightEvents: CalendarAvailabilityEvent[];
        allEvents: CalendarAvailabilityEvent[];
      }
    >();
    if (!availabilityData?.events) return map;

    for (const evt of availabilityData.events) {
      const dateKey = evt.start; // "YYYY-MM-DD"
      const session = evt.session || "DAY";
      const existing = map.get(dateKey) || {
        dayEvents: [],
        nightEvents: [],
        allEvents: [],
      };

      if (session === "DAY") {
        existing.dayEvents.push(evt);
        if (!existing.DAY || evt.status === "CONFIRMED" || (evt.status === "HOLD" && existing.DAY.status !== "CONFIRMED")) {
          existing.DAY = evt;
        }
      } else {
        existing.nightEvents.push(evt);
        if (!existing.NIGHT || evt.status === "CONFIRMED" || (evt.status === "HOLD" && existing.NIGHT.status !== "CONFIRMED")) {
          existing.NIGHT = evt;
        }
      }

      existing.allEvents.push(evt);
      map.set(dateKey, existing);
    }
    return map;
  }, [availabilityData]);

  // Search Date parsing and availability computation
  const parsedSearchDate = useMemo(() => {
    return parseSearchDate(searchQuery, currentDate);
  }, [searchQuery, currentDate]);

  const searchDateAvailability = useMemo(() => {
    if (!parsedSearchDate) return null;
    const dateKey = format(parsedSearchDate, "yyyy-MM-dd");
    const sessions = availabilityMap.get(dateKey);
    const dayEvt = sessions?.DAY;
    const nightEvt = sessions?.NIGHT;

    const isDayAvailable = !dayEvt;
    const isNightAvailable = !nightEvt;
    const isBothAvailable = isDayAvailable && isNightAvailable;
    const isFullyBooked = dayEvt?.status === "CONFIRMED" && nightEvt?.status === "CONFIRMED";
    const isBlocked = dayEvt?.status === "BLOCKED" && nightEvt?.status === "BLOCKED";

    return {
      date: parsedSearchDate,
      dateKey,
      formattedDate: format(parsedSearchDate, "EEEE, d MMMM yyyy"),
      dayEvt,
      nightEvt,
      isDayAvailable,
      isNightAvailable,
      isBothAvailable,
      isFullyBooked,
      isBlocked,
    };
  }, [parsedSearchDate, availabilityMap]);

  // Non-date search (customer name, booking number, notes)
  const matchingEvents = useMemo(() => {
    if (!searchQuery.trim() || parsedSearchDate) return [];
    const q = searchQuery.trim().toLowerCase();
    if (!availabilityData?.events) return [];
    return availabilityData.events
      .filter((evt) => {
        return (
          evt.customerName?.toLowerCase().includes(q) ||
          evt.bookingNumber?.toLowerCase().includes(q) ||
          evt.title?.toLowerCase().includes(q) ||
          evt.notes?.toLowerCase().includes(q)
        );
      })
      .slice(0, 5);
  }, [searchQuery, parsedSearchDate, availabilityData]);

  // Jump to specific date & select it
  const selectDateAndJump = (targetDate: Date) => {
    setCurrentDate(targetDate);
    const key = format(targetDate, "yyyy-MM-dd");
    setSelectedDateKey(key);
    setSearchQuery(format(targetDate, "d MMMM yyyy"));
    setSearchDropdownOpen(false);
  };

  // Close search dropdown on click outside
  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (searchContainerRef.current && !searchContainerRef.current.contains(e.target as Node)) {
        setSearchDropdownOpen(false);
      }
    };
    window.addEventListener("mousedown", handleClickOutside);
    return () => window.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Calendar dates calculation for Month View (Monday start)
  const monthDays = useMemo(() => {
    const monthStart = startOfMonth(currentDate);
    const monthEnd = endOfMonth(currentDate);
    const startDate = startOfWeek(monthStart, { weekStartsOn: 1 });
    const endDate = endOfWeek(monthEnd, { weekStartsOn: 1 });
    return eachDayOfInterval({ start: startDate, end: endDate });
  }, [currentDate]);

  // Calendar dates calculation for Week View
  const weekDays = useMemo(() => {
    const startDate = startOfWeek(currentDate, { weekStartsOn: 1 });
    const endDate = endOfWeek(currentDate, { weekStartsOn: 1 });
    return eachDayOfInterval({ start: startDate, end: endDate });
  }, [currentDate]);

  // Monthly 2x2 Overview Statistics (Available days, Booked, On hold, Blocked)
  const monthStats = useMemo(() => {
    const startM = startOfMonth(currentDate);
    const endM = endOfMonth(currentDate);
    const daysInMonth = eachDayOfInterval({ start: startM, end: endM });

    let availableDays = 0;
    let bookedDays = 0;
    let holdDays = 0;
    let blockedDays = 0;

    for (const day of daysInMonth) {
      const dateKey = format(day, "yyyy-MM-dd");
      const dayData = availabilityMap.get(dateKey);
      const dayEvt = dayData?.DAY;
      const nightEvt = dayData?.NIGHT;

      const hasConfirmed = dayEvt?.status === "CONFIRMED" || nightEvt?.status === "CONFIRMED";
      const hasHold = dayEvt?.status === "HOLD" || nightEvt?.status === "HOLD";
      const hasBlocked = dayEvt?.status === "BLOCKED" || nightEvt?.status === "BLOCKED";

      if (hasConfirmed) {
        bookedDays++;
      } else if (hasHold) {
        holdDays++;
      } else if (hasBlocked) {
        blockedDays++;
      } else {
        availableDays++;
      }
    }

    return {
      availableDays,
      bookedDays,
      holdDays,
      blockedDays,
      totalDays: daysInMonth.length,
    };
  }, [currentDate, availabilityMap]);

  // Navigation handlers
  const handlePrev = () => {
    if (viewMode === "month") {
      const prevM = subMonths(currentDate, 1);
      setCurrentDate(prevM);
      setSelectedDateKey(format(prevM, "yyyy-MM-01"));
    } else if (viewMode === "week") {
      const prevW = subWeeks(currentDate, 1);
      setCurrentDate(prevW);
      setSelectedDateKey(format(prevW, "yyyy-MM-dd"));
    } else {
      const prevM = subMonths(currentDate, 1);
      setCurrentDate(prevM);
      setSelectedDateKey(format(prevM, "yyyy-MM-01"));
    }
  };

  const handleNext = () => {
    if (viewMode === "month") {
      const nextM = addMonths(currentDate, 1);
      setCurrentDate(nextM);
      setSelectedDateKey(format(nextM, "yyyy-MM-01"));
    } else if (viewMode === "week") {
      const nextW = addWeeks(currentDate, 1);
      setCurrentDate(nextW);
      setSelectedDateKey(format(nextW, "yyyy-MM-dd"));
    } else {
      const nextM = addMonths(currentDate, 1);
      setCurrentDate(nextM);
      setSelectedDateKey(format(nextM, "yyyy-MM-01"));
    }
  };

  // Helper to open booking modal for a specific date and session
  const openBookingFor = (dateStr: string, session: SessionType = "DAY", prefHallId?: string) => {
    if (isReadOnly) {
      notifyTrialExpired();
      return;
    }
    if (!canManageBookings) return;
    const defaultHall = prefHallId || (activeHallId !== "ALL" ? activeHallId : (hallsData?.[0]?.id || ""));
    setBookingForm((prev) => ({
      ...prev,
      eventDate: dateStr,
      session,
      hallId: defaultHall,
    }));
    setBookingError(null);
    setBookingModalOpen(true);
  };

  // Helper to open block modal for a specific date
  const openBlockFor = (dateStr: string, session: "DAY" | "NIGHT" | "BOTH" = "BOTH", prefHallId?: string) => {
    if (isReadOnly) {
      notifyTrialExpired();
      return;
    }
    const defaultHall = prefHallId || (activeHallId !== "ALL" ? activeHallId : (hallsData?.[0]?.id || ""));
    setBlockForm((prev) => ({
      ...prev,
      date: dateStr,
      session,
      hallId: defaultHall,
    }));
    setBlockError(null);
    setBlockModalOpen(true);
  };

  // Mutations
  const createBookingMutation = useMutation({
    mutationFn: (data: any) => bookingApi.create(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["hall-availability"] });
      queryClient.invalidateQueries({ queryKey: ["owner-bookings"] });
      queryClient.invalidateQueries({ queryKey: ["owner-overview"] });
      queryClient.invalidateQueries({ queryKey: ["owner-customers"] });
      queryClient.invalidateQueries({ queryKey: ["customer-ledger"] });
      queryClient.invalidateQueries({ queryKey: ["owner-payments"] });
      queryClient.invalidateQueries({ queryKey: ["owner-hall-income-breakdown"] });
      setBookingModalOpen(false);
      // Immediately jump to the booked date so the owner sees it instantly!
      if (bookingForm.eventDate) {
        try {
          const d = parseISO(bookingForm.eventDate);
          if (isValid(d)) {
            setCurrentDate(d);
            setSelectedDateKey(bookingForm.eventDate);
          }
        } catch {}
      }
    },
    onError: (err: any) => {
      setBookingError(err?.response?.data?.message || err?.message || "Failed to create booking.");
    },
  });

  const blockDateMutation = useMutation({
    mutationFn: (data: any) => bookingApi.blockDate(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["hall-availability"] });
      queryClient.invalidateQueries({ queryKey: ["owner-bookings"] });
      queryClient.invalidateQueries({ queryKey: ["owner-overview"] });
      setBlockModalOpen(false);
    },
    onError: (err: any) => {
      setBlockError(err?.response?.data?.message || err?.message || "Failed to block date.");
    },
  });

  const unblockMutation = useMutation({
    mutationFn: (id: string) => bookingApi.unblockDate(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["hall-availability"] });
      queryClient.invalidateQueries({ queryKey: ["owner-bookings"] });
      queryClient.invalidateQueries({ queryKey: ["owner-overview"] });
    },
    onError: (err: any) => {
      alert(err?.response?.data?.message || err?.message || "Failed to reopen date.");
    },
  });

  // New owners have no hall record yet: create their hall the first time it is needed
  const resolveHallId = async (preferred: string): Promise<string> => {
    if (preferred) return preferred;
    const id = await ensureOwnerHall(hallDisplayName);
    HALL_QUERY_KEYS.forEach((k) => queryClient.invalidateQueries({ queryKey: [k] }));
    return id;
  };

  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBookingError(null);
    let targetHallId = activeHallId !== "ALL" ? activeHallId : (bookingForm.hallId || hallsData?.[0]?.id || "");
    try {
      targetHallId = await resolveHallId(targetHallId);
    } catch (err: any) {
      setBookingError(err?.message || "Could not set up your hall. Please try again.");
      return;
    }
    createBookingMutation.mutate({
      ...bookingForm,
      totalAmount: Number(bookingForm.totalAmount) || 0,
      advanceAmount: Number(bookingForm.advanceAmount) || 0,
      hallId: targetHallId,
    });
  };

  const handleBlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBlockError(null);
    let targetHallId = activeHallId !== "ALL" ? activeHallId : (blockForm.hallId || hallsData?.[0]?.id || "");
    try {
      targetHallId = await resolveHallId(targetHallId);
    } catch (err: any) {
      setBlockError(err?.message || "Could not set up your hall. Please try again.");
      return;
    }
    blockDateMutation.mutate({
      hallId: targetHallId,
      date: blockForm.date,
      reason: blockForm.reason,
      session: blockForm.session,
    });
  };

  // Target Selected Day Data for Right Sidebar Card
  const selectedDate = useMemo(() => {
    if (!selectedDateKey) return currentDate;
    try {
      const parsed = parseISO(selectedDateKey);
      return isValid(parsed) ? parsed : currentDate;
    } catch {
      return currentDate;
    }
  }, [selectedDateKey, currentDate]);

  const selectedDayOfWeek = useMemo(() => {
    return format(selectedDate, "EEEE").toUpperCase();
  }, [selectedDate]);

  const selectedFormattedDate = useMemo(() => {
    return format(selectedDate, "d MMMM yyyy");
  }, [selectedDate]);

  const selectedDaySessions = useMemo(() => {
    if (!selectedDateKey) return null;
    return availabilityMap.get(selectedDateKey) || null;
  }, [selectedDateKey, availabilityMap]);

  const selDayEvt = selectedDaySessions?.DAY;
  const selNightEvt = selectedDaySessions?.NIGHT;

  if (!canManageCalendar) {
    return (
      <PermissionGuard
        required={STAFF_PERMISSIONS.MANAGE_CALENDAR}
        title="Calendar Access Restricted"
      >
        {null}
      </PermissionGuard>
    );
  }

  return (
    <div className="w-full min-h-full lg:h-full lg:max-h-full p-3 sm:p-4 lg:px-4 lg:py-2 bg-[#f5f0e8] text-[#1f2421] flex flex-col gap-3.5 lg:gap-2 lg:justify-between select-none font-sans overflow-y-auto lg:overflow-hidden pb-16 lg:pb-0">
      {/* ============================================================== */}
      {/* 1. TOP HEADER SECTION (Title, Subtitle, Search Bar, Actions)   */}
      {/* ============================================================== */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-2.5 shrink-0">
        <div>
          <h1 className="font-serif text-xl sm:text-2xl font-normal text-[#1f2421] tracking-tight leading-tight">
            Availability
          </h1>
          <p className="text-[11px] sm:text-xs text-[#6c726d] font-normal mt-0.5">
            Day and night sessions for every date, at a glance.
          </p>
        </div>

        {/* Right Controls: Date Search Area, Block date, New booking */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 w-full lg:w-auto">
          {/* Date Availability Search Bar & Live Checker */}
          <div ref={searchContainerRef} className="relative w-full sm:w-64 md:w-72 xl:w-80">
            <div className="relative flex items-center">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#7a6f60]" />
              <input
                type="text"
                value={searchQuery}
                onFocus={() => {
                  if (searchQuery.trim()) setSearchDropdownOpen(true);
                }}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchDropdownOpen(true);
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    if (searchDateAvailability) {
                      selectDateAndJump(searchDateAvailability.date);
                    } else if (matchingEvents.length > 0) {
                      const d = parseISO(matchingEvents[0].start);
                      if (isValid(d)) selectDateAndJump(d);
                    }
                  } else if (e.key === "Escape") {
                    setSearchDropdownOpen(false);
                  }
                }}
                placeholder="Search date (e.g. 15 Jan) or customer..."
                className="w-full rounded-lg border border-[#d6cec3] bg-white py-2 pl-9 pr-8 text-xs sm:text-sm text-[#1f2421] placeholder-[#7a6f60] focus:border-[#1e382b] focus:ring-1 focus:ring-[#1e382b]/30 focus:outline-none transition shadow-2xs font-medium"
              />

              {/* Clear Button */}
              {searchQuery && (
                <div className="absolute right-2 top-1/2 -translate-y-1/2 flex items-center">
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery("");
                      setSearchDropdownOpen(false);
                    }}
                    className="rounded-full p-1 text-[#7a6f60] hover:text-[#1f2421] hover:bg-[#ebe3d7] transition cursor-pointer"
                    title="Clear search"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>

            {/* Floating Dropdown Results: Checks Date Availability Live */}
            {searchDropdownOpen && searchQuery.trim() && (
              <div className="absolute left-0 sm:left-auto sm:right-0 top-full mt-1.5 w-full sm:w-[380px] rounded-2xl border border-[#e5ded4] bg-white shadow-xl z-50 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
                {searchDateAvailability ? (
                  <div className="p-3.5 space-y-3">
                    {/* Header with Date & Overall Status Badge */}
                    <div className="flex items-start justify-between gap-2 border-b border-[#e5ded4] pb-2.5">
                      <div>
                        <span className="text-[10px] uppercase font-bold tracking-wider text-[#7a6f60] block">
                          Availability Check
                        </span>
                        <h4 className="font-serif text-sm sm:text-base font-bold text-[#1f2421]">
                          {searchDateAvailability.formattedDate}
                        </h4>
                      </div>
                      <div>
                        {searchDateAvailability.isBothAvailable ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#cce5d6] bg-[#eaf5ef] px-2.5 py-0.5 text-[11px] font-semibold text-[#1e382b]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#1b5e20]" />
                            Available
                          </span>
                        ) : searchDateAvailability.isFullyBooked ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#fad0d0] bg-[#fdf2f2] px-2.5 py-0.5 text-[11px] font-semibold text-[#991b1b]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#dc2626]" />
                            Fully Booked
                          </span>
                        ) : searchDateAvailability.isBlocked ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-800">
                            <span className="h-1.5 w-1.5 rounded-full bg-slate-700" />
                            Date Blocked
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-[#f4dfb6] bg-[#fef8ed] px-2.5 py-0.5 text-[11px] font-semibold text-[#8a5d12]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#c28e36]" />
                            Partially Available
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Day & Night Breakdown Cards */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                      {/* Day Session Card */}
                      <div className="p-2.5 rounded-xl border border-[#e5ded4] bg-[#faf7f2] flex flex-col justify-between">
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-[#1f2421] flex items-center gap-1">
                              <SunMedium className="h-3.5 w-3.5 text-amber-600" /> Day
                            </span>
                            {searchDateAvailability.isDayAvailable ? (
                              <span className="text-[10px] font-bold text-[#1b5e20] bg-[#eaf5ef] px-2 py-0.5 rounded-full">
                                Available
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold text-[#991b1b] bg-[#fdf2f2] px-2 py-0.5 rounded-full">
                                {searchDateAvailability.dayEvt?.status || "Unavailable"}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#7a6f60] mt-1">
                            {searchDateAvailability.isDayAvailable
                              ? `Open (${getSessionHoursLabel("DAY", sessionSettings)})`
                              : `${searchDateAvailability.dayEvt?.customerName || "Reserved"}`}
                          </p>
                        </div>
                        {searchDateAvailability.isDayAvailable && canManageBookings ? (
                          <button
                            type="button"
                            onClick={() => {
                              selectDateAndJump(searchDateAvailability.date);
                              openBookingFor(searchDateAvailability.dateKey, "DAY");
                            }}
                            className="mt-2 text-center py-1 px-2 rounded-lg bg-[#1e382b] text-white text-[11px] font-semibold hover:bg-[#162a20] transition cursor-pointer"
                          >
                            Book Day
                          </button>
                        ) : searchDateAvailability.dayEvt && searchDateAvailability.dayEvt.status !== "BLOCKED" ? (
                          <button
                            type="button"
                            onClick={() => {
                              selectDateAndJump(searchDateAvailability.date);
                              setViewBookingEvent(searchDateAvailability.dayEvt!);
                              setSearchDropdownOpen(false);
                            }}
                            className="mt-2 text-center py-1 px-2 rounded-lg bg-white border border-[#e5ded4] text-[#1e382b] text-[11px] font-semibold hover:bg-[#faf7f2] transition cursor-pointer flex items-center justify-center gap-1"
                          >
                            <Eye className="h-3 w-3" /> View Details
                          </button>
                        ) : null}
                      </div>

                      {/* Night Session Card */}
                      <div className="p-2.5 rounded-xl border border-[#e5ded4] bg-[#faf7f2] flex flex-col justify-between">
                        <div>
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-[#1f2421] flex items-center gap-1">
                              <Moon className="h-3.5 w-3.5 text-indigo-600" /> Night
                            </span>
                            {searchDateAvailability.isNightAvailable ? (
                              <span className="text-[10px] font-bold text-[#1b5e20] bg-[#eaf5ef] px-2 py-0.5 rounded-full">
                                Available
                              </span>
                            ) : (
                              <span className="text-[10px] font-bold text-[#991b1b] bg-[#fdf2f2] px-2 py-0.5 rounded-full">
                                {searchDateAvailability.nightEvt?.status || "Unavailable"}
                              </span>
                            )}
                          </div>
                          <p className="text-[11px] text-[#7a6f60] mt-1">
                            {searchDateAvailability.isNightAvailable
                              ? `Open (${getSessionHoursLabel("NIGHT", sessionSettings)})`
                              : `${searchDateAvailability.nightEvt?.customerName || "Reserved"}`}
                          </p>
                        </div>
                        {searchDateAvailability.isNightAvailable && canManageBookings ? (
                          <button
                            type="button"
                            onClick={() => {
                              selectDateAndJump(searchDateAvailability.date);
                              openBookingFor(searchDateAvailability.dateKey, "NIGHT");
                            }}
                            className="mt-2 text-center py-1 px-2 rounded-lg bg-[#1e382b] text-white text-[11px] font-semibold hover:bg-[#162a20] transition cursor-pointer"
                          >
                            Book Night
                          </button>
                        ) : searchDateAvailability.nightEvt && searchDateAvailability.nightEvt.status !== "BLOCKED" ? (
                          <button
                            type="button"
                            onClick={() => {
                              selectDateAndJump(searchDateAvailability.date);
                              setViewBookingEvent(searchDateAvailability.nightEvt!);
                              setSearchDropdownOpen(false);
                            }}
                            className="mt-2 text-center py-1 px-2 rounded-lg bg-white border border-[#e5ded4] text-[#1e382b] text-[11px] font-semibold hover:bg-[#faf7f2] transition cursor-pointer flex items-center justify-center gap-1"
                          >
                            <Eye className="h-3 w-3" /> View Details
                          </button>
                        ) : null}
                      </div>
                    </div>

                    {/* Jump to Date Button */}
                    <button
                      type="button"
                      onClick={() => selectDateAndJump(searchDateAvailability.date)}
                      className="w-full flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl bg-[#faf7f2] hover:bg-[#ebe3d7] border border-[#d6cec3] text-xs font-semibold text-[#1f2421] transition cursor-pointer"
                    >
                      <span>View on Calendar</span>
                      <ArrowRight className="h-3.5 w-3.5 text-[#1e382b]" />
                    </button>
                  </div>
                ) : matchingEvents.length > 0 ? (
                  <div className="p-3 space-y-1.5 divide-y divide-[#e5ded4]">
                    <span className="text-[10px] uppercase font-bold tracking-wider text-[#7a6f60] block px-1 pb-1">
                      Matching Reservations
                    </span>
                    {matchingEvents.map((evt) => (
                      <div
                        key={evt.id}
                        onClick={() => {
                          const d = parseISO(evt.start);
                          if (isValid(d)) selectDateAndJump(d);
                        }}
                        className="pt-2 pb-1.5 px-2 hover:bg-[#faf7f2] rounded-xl cursor-pointer transition flex items-center justify-between text-xs"
                      >
                        <div>
                          <p className="font-bold text-[#1f2421]">{evt.customerName || evt.title}</p>
                          <p className="text-[11px] text-[#7a6f60]">
                            {evt.start} • {evt.session === "NIGHT" ? "🌙 Night" : "☀️ Day"}
                          </p>
                        </div>
                        <span className="text-[10px] font-semibold bg-[#eaf5ef] text-[#1b5e20] px-2 py-0.5 rounded-full border border-[#cce5d6]">
                          {evt.status}
                        </span>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div className="p-4 text-center text-xs text-[#7a6f60]">
                    <p className="font-semibold text-[#1f2421]">No date or booking found</p>
                    <p className="text-[11px] mt-1 text-[#7a6f60]">
                      Try typing e.g. <span className="font-mono font-bold text-[#1e382b]">"15 Jan"</span>,{" "}
                      <span className="font-mono font-bold text-[#1e382b]">"2027-01-13"</span>, or a customer name.
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2 sm:flex sm:items-center shrink-0">
            {/* Block Date Button */}
            <button
              onClick={() => openBlockFor(selectedDateKey || format(currentDate, "yyyy-MM-dd"), "BOTH")}
              className="w-full sm:w-auto text-center justify-center rounded-lg border border-[#1f2421]/80 bg-transparent px-3.5 py-2 text-xs sm:text-sm font-medium text-[#1f2421] hover:bg-black/5 transition cursor-pointer"
            >
              Block date
            </button>

            {/* New Booking Button */}
            {canManageBookings && (
              <button
                onClick={() => openBookingFor(selectedDateKey || format(currentDate, "yyyy-MM-dd"), "DAY")}
                className="w-full sm:w-auto text-center justify-center rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-4 py-2 text-xs sm:text-sm font-medium text-white transition cursor-pointer shadow-xs active:scale-[0.98]"
              >
                New booking
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 2. SUB-HEADER BAR (Month/Week/Agenda Tabs + Month Navigation)  */}
      {/* ============================================================== */}
      <div className="flex flex-wrap items-center justify-start gap-2.5 sm:gap-4 shrink-0">
        {/* Left: View Mode Segmented Switcher */}
        <div className="grid grid-cols-3 sm:inline-flex items-center gap-1 rounded-lg bg-[#ebe3d7] p-1 shrink-0 w-full sm:w-auto">
          <button
            onClick={() => setViewMode("month")}
            className={`rounded-md py-1.5 px-3 sm:px-2.5 sm:py-0.5 text-xs font-medium transition cursor-pointer text-center ${
              viewMode === "month"
                ? "bg-white text-[#1f2421] shadow-2xs font-bold"
                : "text-[#5c564d] hover:text-[#1f2421]"
            }`}
          >
            Month
          </button>
          <button
            onClick={() => setViewMode("week")}
            className={`rounded-md py-1.5 px-3 sm:px-2.5 sm:py-0.5 text-xs font-medium transition cursor-pointer text-center ${
              viewMode === "week"
                ? "bg-white text-[#1f2421] shadow-2xs font-bold"
                : "text-[#5c564d] hover:text-[#1f2421]"
            }`}
          >
            Week
          </button>
          <button
            onClick={() => setViewMode("agenda")}
            className={`rounded-md py-1.5 px-3 sm:px-2.5 sm:py-0.5 text-xs font-medium transition cursor-pointer text-center ${
              viewMode === "agenda"
                ? "bg-white text-[#1f2421] shadow-2xs font-bold"
                : "text-[#5c564d] hover:text-[#1f2421]"
            }`}
          >
            Agenda
          </button>
        </div>

        {/* Month Navigation (< Month Year >) + Today Button */}
        <div className="flex items-center justify-between sm:justify-start gap-2 sm:gap-2.5 shrink-0 w-full sm:w-auto bg-[#faf7f2] sm:bg-transparent p-1 sm:p-0 rounded-lg border border-[#e5ded4] sm:border-0">
          <button
            onClick={handlePrev}
            className="flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-lg border border-[#d6cec3] bg-white text-[#1f2421] hover:bg-[#f7f3ec] transition cursor-pointer shadow-2xs active:scale-95"
            aria-label="Previous month"
          >
            <ChevronLeft className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
          </button>

          <h2 className="font-serif text-base sm:text-lg font-normal text-[#1f2421] min-w-[120px] sm:min-w-[130px] text-center select-none">
            {format(currentDate, "MMMM yyyy")}
          </h2>

          <button
            onClick={handleNext}
            className="flex h-8 w-8 sm:h-7 sm:w-7 items-center justify-center rounded-lg border border-[#d6cec3] bg-white text-[#1f2421] hover:bg-[#f7f3ec] transition cursor-pointer shadow-2xs active:scale-95"
            aria-label="Next month"
          >
            <ChevronRight className="h-4 w-4 sm:h-3.5 sm:w-3.5" />
          </button>

          <button
            type="button"
            onClick={() => {
              const now = new Date();
              setCurrentDate(now);
              setSelectedDateKey(format(now, "yyyy-MM-dd"));
            }}
            className="rounded-lg border border-[#d6cec3] bg-white hover:bg-[#ebe3d7] px-2.5 py-1 text-xs font-semibold text-[#1e382b] transition cursor-pointer shadow-2xs ml-1"
            title="Jump to current date"
          >
            Today
          </button>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 3. MAIN BODY (Calendar Card on Left, Sidebar on Right)         */}
      {/* ============================================================== */}
      <div className="flex flex-col lg:grid lg:grid-cols-12 gap-3.5 lg:gap-2.5 items-stretch lg:flex-1 lg:min-h-0 w-full">
        {/* Left Column (8 cols): Calendar Grid Card */}
        <div className="lg:col-span-8 rounded-2xl border border-[#e5ded4] bg-[#faf7f2] overflow-hidden shadow-2xs flex flex-col justify-between w-full lg:h-full lg:min-h-0">
          {/* Day Names Header */}
          <div className="grid grid-cols-7 border-b border-[#e5ded4] bg-[#faf7f2] text-center text-[10px] sm:text-[11px] font-semibold tracking-wider text-[#6b655b] py-1.5 lg:py-1 shrink-0 select-none">
            <div>MON</div>
            <div>TUE</div>
            <div>WED</div>
            <div>THU</div>
            <div>FRI</div>
            <div>SAT</div>
            <div>SUN</div>
          </div>

          {/* Month View Grid */}
          {viewMode === "month" && (
            <div
              className="grid grid-cols-7 divide-x divide-y divide-[#e5ded4] w-full lg:flex-1 lg:min-h-0"
              style={{
                gridTemplateRows: `repeat(${monthDays.length / 7}, minmax(0, 1fr))`,
              }}
            >
              {monthDays.map((day, idx) => {
                const dateKey = format(day, "yyyy-MM-dd");
                const dayNum = format(day, "d");
                const isCurrentMonth = isSameMonth(day, currentDate);
                const isSelected = selectedDateKey === dateKey && isCurrentMonth;

                const dayData = availabilityMap.get(dateKey);
                const dayEvt = dayData?.DAY;
                const nightEvt = dayData?.NIGHT;

                const isDayConfirmed = dayEvt?.status === "CONFIRMED";
                const isNightConfirmed = nightEvt?.status === "CONFIRMED";
                const hasBooking = isDayConfirmed || isNightConfirmed;

                let bookedLabel: string | null = null;
                if (isDayConfirmed && isNightConfirmed) {
                  bookedLabel = "Fully booked";
                } else if (isDayConfirmed) {
                  bookedLabel = "Day booked";
                } else if (isNightConfirmed) {
                  bookedLabel = "Night booked";
                } else if (dayEvt?.status === "HOLD" || nightEvt?.status === "HOLD") {
                  bookedLabel = "On hold";
                } else if (dayEvt?.status === "BLOCKED" || nightEvt?.status === "BLOCKED") {
                  bookedLabel = "Blocked";
                }

                return (
                  <div
                    key={idx}
                    onClick={() => {
                      if (isCurrentMonth) setSelectedDateKey(dateKey);
                    }}
                    className={`relative p-1 sm:p-1.5 flex flex-col justify-between transition select-none overflow-hidden min-h-[50px] sm:min-h-[58px] lg:min-h-0 lg:h-full ${
                      !isCurrentMonth
                        ? "bg-[#f5f0e8]/40 text-[#a8a29e] pointer-events-none"
                        : isSelected
                        ? "bg-white ring-2 ring-[#1e382b] ring-inset z-10 cursor-pointer"
                        : hasBooking
                        ? "bg-[#faebe8] hover:bg-[#f7e3df] cursor-pointer"
                        : "bg-[#faf7f2] hover:bg-[#f3ede3] cursor-pointer"
                    }`}
                  >
                    {/* Top Row: Date Number and Optional Booked Label */}
                    <div className="flex items-center justify-between gap-1 leading-none">
                      <span
                        className={`text-xs sm:text-sm font-semibold leading-none ${
                          !isCurrentMonth
                            ? "text-[#a8a29e]"
                            : hasBooking
                            ? "text-[#8c2d25]"
                            : "text-[#1f2421]"
                        }`}
                      >
                        {dayNum}
                      </span>
                      {isCurrentMonth && bookedLabel && (
                        <span className="text-[8px] sm:text-[9px] font-bold text-[#8c2d25] block leading-none truncate max-w-[42px] sm:max-w-none">
                          {bookedLabel}
                        </span>
                      )}
                    </div>

                    {/* Booked Customer & Status Pills inside day cell */}
                    {isCurrentMonth && (dayEvt || nightEvt) && (
                      <div className="my-0.5 space-y-0.5 overflow-hidden">
                        {dayEvt && dayEvt.status !== "AVAILABLE" && (
                          <div
                            className={`text-[8px] sm:text-[9px] px-1 py-0.5 rounded truncate font-medium flex items-center gap-1 ${
                              dayEvt.status === "CONFIRMED"
                                ? "bg-[#faebe8] text-[#8c2d25] font-semibold"
                                : dayEvt.status === "HOLD"
                                ? "bg-amber-100 text-amber-900 font-semibold"
                                : "bg-slate-200 text-slate-800"
                            }`}
                            title={`Day Session: ${dayEvt.customerName || "Customer"} (${dayEvt.status})`}
                          >
                            <span className="shrink-0">{dayEvt.status === "CONFIRMED" ? "●" : dayEvt.status === "HOLD" ? "▲" : "■"}</span>
                            <span className="truncate">{dayEvt.customerName || "Customer"}</span>
                            <span className="text-[7px] sm:text-[8px] opacity-80 font-bold uppercase shrink-0">
                              (${dayEvt.status === "CONFIRMED" ? "CONF" : dayEvt.status === "HOLD" ? "HOLD" : "BLK"})
                            </span>
                          </div>
                        )}
                        {nightEvt && nightEvt.status !== "AVAILABLE" && (
                          <div
                            className={`text-[8px] sm:text-[9px] px-1 py-0.5 rounded truncate font-medium flex items-center gap-1 ${
                              nightEvt.status === "CONFIRMED"
                                ? "bg-[#faebe8] text-[#8c2d25] font-semibold"
                                : nightEvt.status === "HOLD"
                                ? "bg-amber-100 text-amber-900 font-semibold"
                                : "bg-slate-200 text-slate-800"
                            }`}
                            title={`Night Session: ${nightEvt.customerName || "Customer"} (${nightEvt.status})`}
                          >
                            <span className="shrink-0">{nightEvt.status === "CONFIRMED" ? "●" : nightEvt.status === "HOLD" ? "▲" : "■"}</span>
                            <span className="truncate">{nightEvt.customerName || "Customer"}</span>
                            <span className="text-[7px] sm:text-[8px] opacity-80 font-bold uppercase shrink-0">
                              (${nightEvt.status === "CONFIRMED" ? "CONF" : nightEvt.status === "HOLD" ? "HOLD" : "BLK"})
                            </span>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Bottom Row: Left dot (Day) & Right dot (Night) */}
                    {isCurrentMonth ? (
                      <div className="flex items-center gap-1 sm:gap-1.5 mt-auto pt-1">
                        {/* Left dot: Day Session */}
                        <span
                          title={`Day Session: ${dayEvt ? dayEvt.status : "Available"}`}
                          className={
                            !dayEvt
                              ? "h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full border border-[#8c857b] bg-transparent"
                              : dayEvt.status === "CONFIRMED"
                              ? "h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full bg-[#a83226]"
                              : dayEvt.status === "HOLD"
                              ? "h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full bg-[#d97706]"
                              : "h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-xs bg-[#1f2421]"
                          }
                        />

                        {/* Right dot: Night Session */}
                        <span
                          title={`Night Session: ${nightEvt ? nightEvt.status : "Available"}`}
                          className={
                            !nightEvt
                              ? "h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full border border-[#8c857b] bg-transparent"
                              : nightEvt.status === "CONFIRMED"
                              ? "h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full bg-[#a83226]"
                              : nightEvt.status === "HOLD"
                              ? "h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full bg-[#d97706]"
                              : "h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-xs bg-[#1f2421]"
                          }
                        />
                      </div>
                    ) : (
                      <div className="h-1.5" />
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* Week View */}
          {viewMode === "week" && (
            <div className="grid grid-cols-7 divide-x divide-[#e5ded4] p-2 flex-1 min-h-0">
              {weekDays.map((day, idx) => {
                const dateKey = format(day, "yyyy-MM-dd");
                const daySessions = availabilityMap.get(dateKey);
                const dayEvt = daySessions?.DAY;
                const nightEvt = daySessions?.NIGHT;

                return (
                  <div
                    key={idx}
                    onClick={() => setSelectedDateKey(dateKey)}
                    className={`p-2 min-h-0 flex flex-col justify-between rounded-xl cursor-pointer transition ${
                      selectedDateKey === dateKey ? "bg-white ring-2 ring-[#1e382b]" : "hover:bg-[#f3ede3]"
                    }`}
                  >
                    <div>
                      <span className="text-[10px] font-semibold text-[#7a7368] uppercase">{format(day, "EEE")}</span>
                      <h4 className="text-sm sm:text-base font-bold text-[#1f2421]">{format(day, "d")}</h4>
                    </div>
                    <div className="space-y-1 mt-2 text-[10px] sm:text-[11px]">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={
                            !dayEvt
                              ? "h-2 w-2 rounded-full border border-[#8c857b]"
                              : dayEvt.status === "CONFIRMED"
                              ? "h-2 w-2 rounded-full bg-[#a83226]"
                              : "h-2 w-2 rounded-full bg-[#d97706]"
                          }
                        />
                        <span className="text-[#5c564d] truncate">Day</span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <span
                          className={
                            !nightEvt
                              ? "h-2 w-2 rounded-full border border-[#8c857b]"
                              : nightEvt.status === "CONFIRMED"
                              ? "h-2 w-2 rounded-full bg-[#a83226]"
                              : "h-2 w-2 rounded-full bg-[#d97706]"
                          }
                        />
                        <span className="text-[#5c564d] truncate">Night</span>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Agenda View */}
          {viewMode === "agenda" && (
            <div className="p-2.5 space-y-1 flex-1 overflow-y-auto divide-y divide-[#e5ded4] min-h-0">
              {availabilityData?.events && availabilityData.events.length > 0 ? (
                availabilityData.events.map((evt) => (
                  <div
                    key={evt.id}
                    onClick={() => {
                      setSelectedDateKey(evt.start);
                      if (evt.status !== "BLOCKED") {
                        setViewBookingEvent(evt);
                      }
                    }}
                    className="pt-1.5 pb-1.5 flex items-center justify-between hover:bg-[#f3ede3] px-2 rounded-lg cursor-pointer transition text-xs"
                  >
                    <div>
                      <p className="font-bold text-xs sm:text-sm text-[#1f2421]">{evt.title}</p>
                      <p className="text-[10px] text-[#7a7368]">
                        {evt.start} • {evt.session === "NIGHT" ? "🌙 Night" : "☀️ Day"}
                      </p>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] sm:text-[11px] font-semibold ${
                        evt.status === "CONFIRMED"
                          ? "bg-[#faebe8] text-[#a83226]"
                          : evt.status === "HOLD"
                          ? "bg-amber-50 text-amber-700"
                          : "bg-slate-200 text-slate-800"
                      }`}
                    >
                      {evt.status}
                    </span>
                  </div>
                ))
              ) : (
                <div className="py-8 text-center text-xs text-[#7a7368]">
                  No reservations or blocked dates recorded for this month.
                </div>
              )}
            </div>
          )}

          {/* Bottom Legend Bar */}
          <div className="border-t border-[#e5ded4] p-2.5 sm:px-3 sm:py-1 bg-[#faf7f2] flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[10px] sm:text-[11px] text-[#5c564d] select-none shrink-0">
            <span className="font-medium text-[#1f2421]">Left dot: day</span>
            <span className="font-medium text-[#1f2421]">Right dot: night</span>
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full border border-[#8c857b] bg-transparent" />
              <span>Available</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full bg-[#a83226]" />
              <span>Confirmed</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-full bg-[#d97706]" />
              <span>Hold</span>
            </span>
            <span className="flex items-center gap-1.5">
              <span className="h-1.5 w-1.5 sm:h-2 sm:w-2 rounded-xs bg-[#1f2421]" />
              <span>Blocked</span>
            </span>
          </div>
        </div>

        {/* Right Column (4 cols on desktop, full-width on mobile): Selected Day Card + 2x2 Overview Card */}
        <div className="lg:col-span-4 flex flex-col gap-3 lg:gap-2 justify-between w-full lg:h-full lg:min-h-0">
          {/* Card 1: Selected Day Details Card */}
          <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-3.5 sm:p-4 lg:p-3 shadow-2xs w-full lg:flex-1 lg:min-h-0 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-1.5 border-b border-[#e5ded4]">
                <div>
                  <span className="text-[10px] font-semibold text-[#7a7368] uppercase tracking-wider block">
                    {selectedDayOfWeek}
                  </span>
                  <h3 className="font-serif text-base sm:text-lg font-normal text-[#1f2421] mt-0.5">
                    {selectedFormattedDate}
                  </h3>
                </div>
                <span className="text-[10px] font-semibold text-[#1e382b] bg-[#ebe3d7] px-2 py-0.5 rounded-md">
                  Active Date
                </span>
              </div>

              {/* Sessions List */}
              <div className="space-y-2 py-2 sm:py-2.5">
                {/* Day Session */}
                <div
                  onClick={() => {
                    if (selDayEvt && selDayEvt.status !== "BLOCKED") {
                      setViewBookingEvent(selDayEvt);
                    } else if (!selDayEvt) {
                      openBookingFor(selectedDateKey || format(currentDate, "yyyy-MM-dd"), "DAY");
                    }
                  }}
                  title={
                    selDayEvt && selDayEvt.status !== "BLOCKED"
                      ? "Click to view customer & booking details"
                      : !selDayEvt
                      ? "Click to book day session"
                      : undefined
                  }
                  className={`flex items-center justify-between gap-2 p-2 rounded-xl border transition ${
                    selDayEvt && selDayEvt.status !== "BLOCKED"
                      ? "bg-white border-[#e5ded4] hover:border-[#1e382b] hover:shadow-xs cursor-pointer group"
                      : !selDayEvt
                      ? "bg-white/70 border-[#e5ded4]/70 hover:border-[#1e382b]/50 hover:bg-white cursor-pointer"
                      : "bg-white/60 border-[#e5ded4]/60"
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <h4 className="font-bold text-xs text-[#1f2421]">
                      Day session <span className="font-normal text-[10px] text-[#7a7368]">({getSessionHoursLabel("DAY", sessionSettings)})</span>
                    </h4>
                    <p className="text-[10px] text-[#7a7368] mt-0.5 truncate">
                      {!selDayEvt
                        ? "Open for booking"
                        : selDayEvt.status === "CONFIRMED"
                        ? `Booked • ${selDayEvt.customerName || "Customer"}`
                        : selDayEvt.status === "HOLD"
                        ? `Hold • ${selDayEvt.customerName || "Customer"}`
                        : "Blocked session"}
                    </p>
                  </div>
                  <div className="shrink-0">
                    {!selDayEvt ? (
                      <span className="inline-block rounded-full border border-[#7a7368]/60 px-2.5 py-0.5 text-[10px] font-medium text-[#1f2421] bg-white">
                        Available
                      </span>
                    ) : selDayEvt.status === "CONFIRMED" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#faebe8] border border-[#a83226]/40 text-[#a83226] px-2.5 py-0.5 text-[10px] font-semibold group-hover:bg-[#f8ded9] transition">
                        <Eye className="h-3 w-3" />
                        Booked
                      </span>
                    ) : selDayEvt.status === "HOLD" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-300 text-amber-700 px-2.5 py-0.5 text-[10px] font-semibold group-hover:bg-amber-100 transition">
                        <Eye className="h-3 w-3" />
                        Hold
                      </span>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <span className="inline-block rounded-full bg-slate-200 text-slate-800 px-2.5 py-0.5 text-[10px] font-semibold">
                          Blocked
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (confirm("Are you sure you want to reopen and unblock this Day session?")) {
                              unblockMutation.mutate(selDayEvt.id);
                            }
                          }}
                          disabled={unblockMutation.isPending}
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white px-2 py-0.5 text-[10px] font-semibold transition cursor-pointer shadow-2xs active:scale-95"
                          title="Reopen Day Session"
                        >
                          <Unlock className="h-2.5 w-2.5" />
                          <span>Reopen</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                {/* Night Session */}
                <div
                  onClick={() => {
                    if (selNightEvt && selNightEvt.status !== "BLOCKED") {
                      setViewBookingEvent(selNightEvt);
                    } else if (!selNightEvt) {
                      openBookingFor(selectedDateKey || format(currentDate, "yyyy-MM-dd"), "NIGHT");
                    }
                  }}
                  title={
                    selNightEvt && selNightEvt.status !== "BLOCKED"
                      ? "Click to view customer & booking details"
                      : !selNightEvt
                      ? "Click to book night session"
                      : undefined
                  }
                  className={`flex items-center justify-between gap-2 p-2 rounded-xl border transition ${
                    selNightEvt && selNightEvt.status !== "BLOCKED"
                      ? "bg-white border-[#e5ded4] hover:border-[#1e382b] hover:shadow-xs cursor-pointer group"
                      : !selNightEvt
                      ? "bg-white/70 border-[#e5ded4]/70 hover:border-[#1e382b]/50 hover:bg-white cursor-pointer"
                      : "bg-white/60 border-[#e5ded4]/60"
                  }`}
                >
                  <div className="flex-1 min-w-0">
                    <h4 className="font-bold text-xs text-[#1f2421]">
                      Night session <span className="font-normal text-[10px] text-[#7a7368]">({getSessionHoursLabel("NIGHT", sessionSettings)})</span>
                    </h4>
                    <p className="text-[10px] text-[#7a7368] mt-0.5 truncate">
                      {!selNightEvt
                        ? "Open for booking"
                        : selNightEvt.status === "CONFIRMED"
                        ? `Booked • ${selNightEvt.customerName || "Customer"}`
                        : selNightEvt.status === "HOLD"
                        ? `Hold • ${selNightEvt.customerName || "Customer"}`
                        : "Blocked session"}
                    </p>
                  </div>
                  <div className="shrink-0">
                    {!selNightEvt ? (
                      <span className="inline-block rounded-full border border-[#7a7368]/60 px-2.5 py-0.5 text-[10px] font-medium text-[#1f2421] bg-white">
                        Available
                      </span>
                    ) : selNightEvt.status === "CONFIRMED" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[#faebe8] border border-[#a83226]/40 text-[#a83226] px-2.5 py-0.5 text-[10px] font-semibold group-hover:bg-[#f8ded9] transition">
                        <Eye className="h-3 w-3" />
                        Booked
                      </span>
                    ) : selNightEvt.status === "HOLD" ? (
                      <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-300 text-amber-700 px-2.5 py-0.5 text-[10px] font-semibold group-hover:bg-amber-100 transition">
                        <Eye className="h-3 w-3" />
                        Hold
                      </span>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        <span className="inline-block rounded-full bg-slate-200 text-slate-800 px-2.5 py-0.5 text-[10px] font-semibold">
                          Blocked
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (confirm("Are you sure you want to reopen and unblock this Night session?")) {
                              unblockMutation.mutate(selNightEvt.id);
                            }
                          }}
                          disabled={unblockMutation.isPending}
                          className="inline-flex items-center gap-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white px-2 py-0.5 text-[10px] font-semibold transition cursor-pointer shadow-2xs active:scale-95"
                          title="Reopen Night Session"
                        >
                          <Unlock className="h-2.5 w-2.5" />
                          <span>Reopen</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* Action Button: Book this date */}
            {canManageBookings && (!selDayEvt || !selNightEvt) ? (
              <button
                onClick={() =>
                  openBookingFor(
                    selectedDateKey || format(currentDate, "yyyy-MM-dd"),
                    !selDayEvt ? "DAY" : "NIGHT"
                  )
                }
                className="w-full mt-2 rounded-xl bg-[#1e382b] hover:bg-[#162a20] text-white py-2.5 lg:py-1.5 text-xs sm:text-sm font-semibold transition text-center shadow-xs cursor-pointer active:scale-[0.99]"
              >
                Book this date
              </button>
            ) : selDayEvt && selNightEvt ? (
              <button
                disabled
                className="w-full mt-2 rounded-xl bg-slate-200 text-slate-500 py-2.5 lg:py-1.5 text-xs sm:text-sm font-semibold text-center cursor-not-allowed"
              >
                Fully booked
              </button>
            ) : null}
          </div>

          {/* Card 2: 2x2 Monthly Statistics Card */}
          <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] overflow-hidden shadow-2xs divide-y divide-[#e5ded4] w-full shrink-0">
            <div className="grid grid-cols-2 divide-x divide-[#e5ded4]">
              <div className="p-3 sm:p-3.5 lg:px-2.5 lg:py-1.5">
                <div className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-xl sm:text-2xl lg:text-lg text-[#1f2421] leading-tight">
                  {monthStats.availableDays}
                </div>
                <p className="text-[11px] lg:text-[10px] text-[#7a7368] font-medium leading-tight mt-0.5">Available days</p>
              </div>
              <div className="p-3 sm:p-3.5 lg:px-2.5 lg:py-1.5">
                <div className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-xl sm:text-2xl lg:text-lg text-[#1f2421] leading-tight">
                  {monthStats.bookedDays}
                </div>
                <p className="text-[11px] lg:text-[10px] text-[#7a7368] font-medium leading-tight mt-0.5">Booked</p>
              </div>
            </div>
            <div className="grid grid-cols-2 divide-x divide-[#e5ded4]">
              <div className="p-3 sm:p-3.5 lg:px-2.5 lg:py-1.5">
                <div className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-xl sm:text-2xl lg:text-lg text-[#1f2421] leading-tight">
                  {monthStats.holdDays}
                </div>
                <p className="text-[11px] lg:text-[10px] text-[#7a7368] font-medium leading-tight mt-0.5">On hold</p>
              </div>
              <div className="p-3 sm:p-3.5 lg:px-2.5 lg:py-1.5">
                <div className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-xl sm:text-2xl lg:text-lg text-[#1f2421] leading-tight">
                  {monthStats.blockedDays}
                </div>
                <p className="text-[11px] lg:text-[10px] text-[#7a7368] font-medium leading-tight mt-0.5">Blocked</p>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 4. MODALS (Create Booking & Block Date)                         */}
      {/* ============================================================== */}
      {/* Create Booking Modal */}
      <Modal
        isOpen={bookingModalOpen}
        onClose={() => setBookingModalOpen(false)}
        maxWidth="max-w-xl"
      >
        <div className="flex items-center justify-between border-b border-[#e5ded4] pb-3 mb-4">
          <div>
            <h3 className="font-serif text-xl text-[#1f2421]">Book Wedding Hall Date</h3>
            <p className="text-xs text-[#7a7368]">Create confirmed reservation or temporary token hold</p>
          </div>
          <button
            onClick={() => setBookingModalOpen(false)}
            className="text-slate-400 hover:text-slate-600 rounded-lg p-1"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {bookingError && (
          <div className="mb-4 flex items-center gap-2 rounded-xl bg-rose-50 p-3.5 text-xs text-rose-700 border border-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{bookingError}</span>
          </div>
        )}

        <form onSubmit={handleBookingSubmit} className="space-y-4">
          {/* Single Hall Venue Display */}
          <div>
            <label className="block text-xs font-bold text-slate-700">Wedding Hall Venue</label>
            <div className="mt-1 relative">
              <input
                type="text"
                readOnly
                disabled
                value={hallDisplayName}
                className="w-full rounded-xl border border-slate-200 bg-[#ebe3d7]/30 pl-3.5 pr-10 py-2.5 text-sm font-bold text-[#1e382b] cursor-not-allowed select-none"
              />
              <Building2 className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#1e382b]" />
            </div>
          </div>

          {/* Session Selector (Day / Night) */}
          <div>
            <label className="block text-xs font-bold text-slate-700">Booking Session</label>
            <div className="grid grid-cols-2 gap-2.5 mt-1.5">
              <button
                type="button"
                onClick={() => setBookingForm((prev) => ({ ...prev, session: "DAY" }))}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition border cursor-pointer ${
                  bookingForm.session === "DAY"
                    ? "bg-[#1e382b] text-white border-[#1e382b]"
                    : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                }`}
              >
                <SunMedium className="h-4 w-4" />
                <span>☀️ Day Session ({getSessionHoursLabel("DAY", sessionSettings)})</span>
              </button>

              <button
                type="button"
                onClick={() => setBookingForm((prev) => ({ ...prev, session: "NIGHT" }))}
                className={`flex items-center justify-center gap-2 py-2.5 px-3 rounded-xl text-xs font-bold transition border cursor-pointer ${
                  bookingForm.session === "NIGHT"
                    ? "bg-[#1e382b] text-white border-[#1e382b]"
                    : "bg-white text-gray-700 border-gray-200 hover:bg-gray-50"
                }`}
              >
                <Moon className="h-4 w-4" />
                <span>🌙 Night Session ({getSessionHoursLabel("NIGHT", sessionSettings)})</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700">Customer Name</label>
              <input
                type="text"
                required
                value={bookingForm.customerName}
                onChange={(e) => setBookingForm({ ...bookingForm, customerName: e.target.value })}
                placeholder="Full Name"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1e382b] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700">Phone Number</label>
              <input
                type="tel"
                required
                value={bookingForm.customerPhone}
                onChange={(e) => setBookingForm({ ...bookingForm, customerPhone: e.target.value })}
                placeholder="0300-1234567"
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1e382b] focus:outline-none"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700">Event Date</label>
              <input
                type="date"
                required
                value={bookingForm.eventDate}
                onChange={(e) => setBookingForm({ ...bookingForm, eventDate: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1e382b] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700">Event Type</label>
              <select
                value={bookingForm.eventType}
                onChange={(e) => setBookingForm({ ...bookingForm, eventType: e.target.value })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1e382b] focus:outline-none"
              >
                {BOOKING_EVENT_TYPES.map((type) => (
                  <option key={type.value} value={type.value}>
                    {type.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700">Booking Status</label>
              <select
                value={bookingForm.status}
                onChange={(e) => setBookingForm({ ...bookingForm, status: e.target.value as "HOLD" | "CONFIRMED" })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1e382b] focus:outline-none"
              >
                <option value="CONFIRMED">Confirmed</option>
                <option value="HOLD">Temporary Hold (Token)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block text-xs font-bold text-slate-700">Total Rent (PKR)</label>
              <input
                type="number"
                required
                value={bookingForm.totalAmount}
                onChange={(e) => setBookingForm({ ...bookingForm, totalAmount: Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1e382b] focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700">Advance Paid (PKR)</label>
              <input
                type="number"
                placeholder="0"
                value={bookingForm.advanceAmount === 0 || bookingForm.advanceAmount === "" ? "" : bookingForm.advanceAmount}
                onChange={(e) => setBookingForm({ ...bookingForm, advanceAmount: e.target.value === "" ? "" : Number(e.target.value) })}
                className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1e382b] focus:outline-none"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700">Special Notes</label>
            <textarea
              rows={2}
              value={bookingForm.notes}
              onChange={(e) => setBookingForm({ ...bookingForm, notes: e.target.value })}
              placeholder="Stage decoration, catering, sound system requirements..."
              className="mt-1 w-full rounded-xl border border-slate-200 p-3 text-xs text-slate-900 focus:border-[#1e382b] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-[#e5ded4]">
            <button
              type="button"
              onClick={() => setBookingModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createBookingMutation.isPending}
              className="rounded-xl bg-[#1e382b] hover:bg-[#162a20] px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50 transition cursor-pointer"
            >
              {createBookingMutation.isPending ? "Booking..." : "Confirm Booking"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Block Date Modal */}
      <Modal
        isOpen={blockModalOpen}
        onClose={() => setBlockModalOpen(false)}
        maxWidth="max-w-md"
      >
        <div className="flex items-center justify-between border-b border-[#e5ded4] pb-3 mb-4">
          <h3 className="font-serif text-xl text-[#1f2421]">Block Hall Date / Session</h3>
          <button
            onClick={() => setBlockModalOpen(false)}
            className="text-slate-400 hover:text-slate-600 rounded-lg p-1"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {blockError && (
          <div className="mb-4 flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-700 border border-rose-200">
            <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
            <span>{blockError}</span>
          </div>
        )}

        <form onSubmit={handleBlockSubmit} className="space-y-4">
          {/* Single Hall Venue Display */}
          <div>
            <label className="block text-xs font-bold text-slate-700">Wedding Hall Venue</label>
            <div className="mt-1 relative">
              <input
                type="text"
                readOnly
                disabled
                value={hallDisplayName}
                className="w-full rounded-xl border border-slate-200 bg-[#ebe3d7]/30 pl-3.5 pr-10 py-2.5 text-sm font-bold text-[#1e382b] cursor-not-allowed select-none"
              />
              <Building2 className="absolute right-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#1e382b]" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700">Date to Block</label>
            <input
              type="date"
              required
              value={blockForm.date}
              onChange={(e) => setBlockForm({ ...blockForm, date: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1e382b] focus:outline-none"
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700">Session to Block</label>
            <select
              value={blockForm.session}
              onChange={(e) => setBlockForm({ ...blockForm, session: e.target.value as any })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1e382b] focus:outline-none"
            >
              <option value="BOTH">Full Day (Day & Night)</option>
              <option value="DAY">☀️ Day Session Only</option>
              <option value="NIGHT">🌙 Night Session Only</option>
            </select>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700">Reason</label>
            <input
              type="text"
              required
              value={blockForm.reason}
              onChange={(e) => setBlockForm({ ...blockForm, reason: e.target.value })}
              className="mt-1 w-full rounded-xl border border-slate-200 px-3.5 py-2.5 text-sm text-slate-900 focus:border-[#1e382b] focus:outline-none"
            />
          </div>

          <div className="flex justify-end gap-2.5 pt-3 border-t border-[#e5ded4]">
            <button
              type="button"
              onClick={() => setBlockModalOpen(false)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-bold text-slate-600 hover:bg-slate-50 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={blockDateMutation.isPending}
              className="rounded-xl bg-[#1e382b] hover:bg-[#162a20] px-5 py-2.5 text-xs font-bold text-white disabled:opacity-50 transition cursor-pointer"
            >
              {blockDateMutation.isPending ? "Blocking..." : "Block Session"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Customer & Complete Booking Details Modal */}
      <Modal
        isOpen={!!viewBookingEvent}
        onClose={() => setViewBookingEvent(null)}
        maxWidth="max-w-xl"
      >
        {viewBookingEvent && (
          <div className="printable-area font-sans">
            {/* Official Printable Header (Visible only when printed) */}
            <div className="hidden print:block border-b-2 border-[#1e382b] pb-4 mb-4">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-2xl font-serif font-bold text-[#1e382b] uppercase tracking-tight">
                    {fullBookingData?.hall?.name || hallDisplayName}
                  </h2>
                  <p className="text-xs font-bold text-[#7a7368] uppercase tracking-wider mt-0.5">
                    Official Banquet & Event Reservation Statement
                  </p>
                  <p className="text-[11px] text-[#7a7368] mt-0.5">
                    Venue Location: {fullBookingData?.hall?.city || "Peshawar, Khyber Pakhtunkhwa"}
                  </p>
                </div>
                <div className="text-right">
                  <span className="inline-block rounded-md bg-[#eaf5ef] border border-[#cce5d6] px-2.5 py-1 text-xs font-bold font-mono text-[#1e382b]">
                    {fullBookingData?.bookingNumber || viewBookingEvent.bookingNumber || `BK-${viewBookingEvent.id.slice(0, 8)}`}
                  </span>
                  <p className="text-[11px] text-[#7a7368] font-mono mt-1">
                    Date Issued: {format(new Date(), "dd MMM yyyy")}
                  </p>
                  <p className="text-[11px] font-bold text-[#1e382b] mt-0.5">
                    Status: {viewBookingEvent.status === "CONFIRMED" ? "CONFIRMED" : viewBookingEvent.status === "HOLD" ? "ON HOLD" : "BLOCKED"}
                  </p>
                </div>
              </div>
            </div>

            {/* Header (On-screen only) */}
            <div className="flex items-start justify-between border-b border-[#e5ded4] pb-3 mb-4 print:hidden">
              <div>
                <span className="text-[10px] font-bold text-[#7a7368] uppercase tracking-wider block">
                  Customer & Booking Details
                </span>
                <div className="flex items-center gap-2 mt-0.5">
                  <h3 className="font-serif text-xl sm:text-2xl text-[#1f2421]">
                    {fullBookingData?.bookingNumber || viewBookingEvent.bookingNumber || `Reservation #${viewBookingEvent.id.slice(0, 8)}`}
                  </h3>
                  {viewBookingEvent.status === "CONFIRMED" ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#cce5d6] bg-[#eaf5ef] px-2.5 py-0.5 text-[11px] font-semibold text-[#1e382b]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#1b5e20]" /> Confirmed
                    </span>
                  ) : viewBookingEvent.status === "HOLD" ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-[#f4dfb6] bg-[#fef8ed] px-2.5 py-0.5 text-[11px] font-semibold text-[#8a5d12]">
                      <span className="h-1.5 w-1.5 rounded-full bg-[#c28e36]" /> On Hold
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                      Blocked
                    </span>
                  )}
                </div>
              </div>
              <button
                onClick={() => setViewBookingEvent(null)}
                className="text-slate-400 hover:text-slate-600 rounded-lg p-1 transition cursor-pointer"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-3.5">
              {/* Customer Contact Card */}
              <div className="rounded-xl border border-[#e5ded4] bg-white p-3.5 sm:p-4 shadow-2xs print:border-[#d6cec3]">
                <div className="flex items-center gap-1.5 pb-2 mb-2.5 border-b border-[#f0ebe1] text-[11px] font-bold uppercase tracking-wider text-[#7a7368]">
                  <User className="h-3.5 w-3.5 text-[#1e382b]" /> Customer Profile
                </div>
                <div className="space-y-2">
                  <div>
                    <span className="text-[10px] text-[#7a7368] font-medium block">Full Name</span>
                    <p className="font-bold text-sm sm:text-base text-[#1f2421]">
                      {fullBookingData?.customerName || viewBookingEvent.customerName || "Customer"}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-2 pt-1 border-t border-[#f7f4ee]">
                    <div>
                      <span className="text-[10px] text-[#7a7368] font-medium block">Phone Number</span>
                      {(fullBookingData?.customerPhone || viewBookingEvent.customerPhone) ? (
                        <a
                          href={`tel:${fullBookingData?.customerPhone || viewBookingEvent.customerPhone}`}
                          className="text-xs font-semibold text-[#1e382b] hover:underline flex items-center gap-1 mt-0.5"
                        >
                          <Phone className="h-3 w-3 text-[#7a7368]" />
                          {fullBookingData?.customerPhone || viewBookingEvent.customerPhone}
                        </a>
                      ) : (
                        <span className="text-xs text-slate-400 italic">No phone recorded</span>
                      )}
                    </div>
                    <div>
                      <span className="text-[10px] text-[#7a7368] font-medium block">Email Address</span>
                      {fullBookingData?.customer?.email ? (
                        <a
                          href={`mailto:${fullBookingData.customer.email}`}
                          className="text-xs font-medium text-[#1f2421] hover:underline flex items-center gap-1 mt-0.5 truncate"
                        >
                          <Mail className="h-3 w-3 text-[#7a7368] shrink-0" />
                          <span className="truncate">{fullBookingData.customer.email}</span>
                        </a>
                      ) : (
                        <span className="text-xs text-slate-400 italic">Not provided</span>
                      )}
                    </div>
                  </div>
                  {fullBookingData?.customer?.address && (
                    <div className="pt-1 border-t border-[#f7f4ee]">
                      <span className="text-[10px] text-[#7a7368] font-medium block">Address / Location</span>
                      <p className="text-xs text-[#5c564d] flex items-center gap-1 mt-0.5">
                        <MapPin className="h-3 w-3 text-[#7a7368] shrink-0" />
                        {fullBookingData.customer.address}
                      </p>
                    </div>
                  )}
                </div>
              </div>

              {/* Reservation & Session Card */}
              <div className="rounded-xl border border-[#e5ded4] bg-white p-3.5 sm:p-4 shadow-2xs print:border-[#d6cec3]">
                <div className="flex items-center gap-1.5 pb-2 mb-2.5 border-b border-[#f0ebe1] text-[11px] font-bold uppercase tracking-wider text-[#7a7368]">
                  <Building2 className="h-3.5 w-3.5 text-[#1e382b]" /> Reservation & Schedule
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 print:grid-cols-2 gap-3 text-xs">
                  <div>
                    <span className="text-[10px] text-[#7a7368] font-medium block">Wedding Hall Venue</span>
                    <p className="font-semibold text-[#1f2421] mt-0.5 truncate">
                      {fullBookingData?.hall?.name || hallDisplayName}
                    </p>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#7a7368] font-medium block">Event Date</span>
                    <p className="font-semibold text-[#1f2421] mt-0.5">
                      {viewBookingEvent.start ? format(parseISO(viewBookingEvent.start), "EEEE, dd MMMM yyyy") : "N/A"}
                    </p>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#7a7368] font-medium block">Session Booked</span>
                    <p className="font-semibold text-[#1f2421] mt-0.5 flex items-center gap-1">
                      {viewBookingEvent.session === "NIGHT" ? (
                        <>
                          <Moon className="h-3.5 w-3.5 text-indigo-700" />
                          <span>Night ({getSessionHoursLabel("NIGHT", sessionSettings)})</span>
                        </>
                      ) : (
                        <>
                          <SunMedium className="h-3.5 w-3.5 text-amber-600" />
                          <span>Day ({getSessionHoursLabel("DAY", sessionSettings)})</span>
                        </>
                      )}
                    </p>
                  </div>
                  <div>
                    <span className="text-[10px] text-[#7a7368] font-medium block">Event Type</span>
                    <p className="font-semibold text-[#1f2421] mt-0.5 tracking-wide">
                      {formatEventTypeLabel(
                        fullBookingData?.eventType || viewBookingEvent?.eventType || "BARAT"
                      )}
                    </p>
                  </div>
                </div>

                {viewBookingEvent.status === "HOLD" && (
                  <div className="mt-3 p-2 rounded-lg bg-[#fef8ed] border border-[#f4dfb6] text-xs text-[#8a5d12] flex items-center gap-2">
                    <Clock className="h-4 w-4 text-[#c28e36] shrink-0" />
                    <span>On hold. This date stays reserved until you confirm or cancel it.</span>
                  </div>
                )}
              </div>

              {/* Financial Breakdown Card */}
              <div className="rounded-xl border border-[#e5ded4] bg-[#faf7f2] p-3.5 sm:p-4 shadow-2xs print:border-[#d6cec3]">
                <div className="flex items-center justify-between pb-2 mb-2.5 border-b border-[#e5ded4]">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-[#7a7368]">
                    Financial Statement
                  </span>
                  {(() => {
                    const total = fullBookingData?.totalAmount ?? viewBookingEvent.totalAmount ?? 0;
                    const advance = fullBookingData?.advanceAmount ?? viewBookingEvent.advanceAmount ?? 0;
                    const remaining = fullBookingData?.remainingAmount ?? viewBookingEvent.remainingAmount ?? (total - advance);
                    if (remaining <= 0 && total > 0) {
                      return (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#cce5d6] bg-[#eaf5ef] px-2.5 py-0.5 text-[10px] font-semibold text-[#1e382b]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#1b5e20]" /> Fully Paid
                        </span>
                      );
                    }
                    if (advance > 0) {
                      return (
                        <span className="inline-flex items-center gap-1 rounded-full border border-[#f4dfb6] bg-[#fef8ed] px-2.5 py-0.5 text-[10px] font-semibold text-[#8a5d12]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#c28e36]" /> Partially Paid
                        </span>
                      );
                    }
                    return (
                      <span className="inline-flex items-center gap-1 rounded-full border border-[#fad0d0] bg-[#fdf2f2] px-2.5 py-0.5 text-[10px] font-semibold text-[#991b1b]">
                        <span className="h-1.5 w-1.5 rounded-full bg-[#dc2626]" /> Unpaid
                      </span>
                    );
                  })()}
                </div>
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="p-2 rounded-lg bg-white border border-[#e5ded4]/80">
                    <span className="text-[10px] text-[#7a7368] font-medium block">Total Agreed</span>
                    <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-xs sm:text-sm text-[#1f2421] mt-0.5">
                      PKR {Number(fullBookingData?.totalAmount ?? viewBookingEvent.totalAmount ?? 0).toLocaleString()}
                    </p>
                  </div>
                  <div className="p-2 rounded-lg bg-white border border-[#e5ded4]/80">
                    <span className="text-[10px] text-[#7a7368] font-medium block">Advance Paid</span>
                    <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-xs sm:text-sm text-[#1e382b] mt-0.5">
                      PKR {Number(fullBookingData?.advanceAmount ?? viewBookingEvent.advanceAmount ?? 0).toLocaleString()}
                    </p>
                  </div>
                  <div className="p-2 rounded-lg bg-white border border-[#e5ded4]/80">
                    <span className="text-[10px] text-[#7a7368] font-medium block">Remaining Due</span>
                    <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-xs sm:text-sm text-[#991b1b] mt-0.5">
                      PKR {(
                        fullBookingData?.remainingAmount ??
                        viewBookingEvent.remainingAmount ??
                        Math.max(
                          0,
                          (fullBookingData?.totalAmount ?? viewBookingEvent.totalAmount ?? 0) -
                            (fullBookingData?.advanceAmount ?? viewBookingEvent.advanceAmount ?? 0) -
                            (fullBookingData?.waivedAmount ?? viewBookingEvent.waivedAmount ?? 0)
                        )
                      ).toLocaleString()}
                    </p>
                  </div>
                </div>
                {Number(fullBookingData?.waivedAmount ?? viewBookingEvent.waivedAmount ?? 0) > 0 && (
                  <div className="mt-2 rounded-lg border border-amber-200 bg-amber-50/80 px-3 py-1.5 flex items-center justify-between text-[11px] text-amber-900">
                    <span>
                      Waived Discount
                      {(fullBookingData?.waiveReason || viewBookingEvent.waiveReason)
                        ? ` (${fullBookingData?.waiveReason || viewBookingEvent.waiveReason})`
                        : ""}
                    </span>
                    <span className="font-bold">
                      - PKR {Number(fullBookingData?.waivedAmount ?? viewBookingEvent.waivedAmount ?? 0).toLocaleString()}
                    </span>
                  </div>
                )}
              </div>

              {/* Special Notes (if any) */}
              {(fullBookingData?.notes || viewBookingEvent.notes) && (
                <div className="rounded-xl border border-[#e5ded4] bg-white p-3 text-xs text-[#5c564d] print:border-[#d6cec3]">
                  <span className="text-[10px] text-[#7a7368] font-bold uppercase tracking-wider block mb-1">
                    Booking Notes
                  </span>
                  <p>{fullBookingData?.notes || viewBookingEvent.notes}</p>
                </div>
              )}

              {/* Official Printable Footer with Signatures (Visible only when printed) */}
              <div className="hidden print:block pt-8 mt-6 border-t border-[#d6cec3]">
                <div className="grid grid-cols-2 gap-12 text-center text-xs">
                  <div>
                    <div className="border-b border-[#1f2421] pb-8 mb-2" />
                    <p className="font-bold text-[#1f2421]">Authorized Hall Management</p>
                    <p className="text-[10px] text-[#7a7368]">Official Signature & Stamp</p>
                  </div>
                  <div>
                    <div className="border-b border-[#1f2421] pb-8 mb-2" />
                    <p className="font-bold text-[#1f2421]">Customer Acceptance</p>
                  </div>
                </div>
                <p className="text-[9px] text-[#7a7368] text-center mt-6">
                  This document serves as an official computer-generated reservation confirmation issued by Chamkani Gathering Hall System.
                </p>
              </div>
            </div>

            {/* Modal Actions (On-screen only) */}
            <div className="flex flex-wrap items-center justify-between gap-2.5 pt-4 mt-4 border-t border-[#e5ded4] print:hidden">
              {canPrintVoucher ? (
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="rounded-xl border border-[#e5ded4] bg-white hover:bg-[#faf7f2] px-3.5 py-2 text-xs font-bold text-[#1f2421] transition flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-[0.98]"
                >
                  <Printer className="h-3.5 w-3.5 text-[#7a7368]" /> Print Voucher
                </button>
              ) : (
                <div />
              )}
              <div className="flex items-center gap-2">
                {canManageBookings && (
                  <Link
                    href={`/dashboard/bookings?search=${encodeURIComponent(
                      fullBookingData?.bookingNumber || viewBookingEvent.bookingNumber || ""
                    )}`}
                    className="rounded-xl bg-[#1e382b] hover:bg-[#162a20] px-4 py-2 text-xs font-bold text-white transition flex items-center gap-1.5 cursor-pointer shadow-xs active:scale-[0.98]"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> View in Bookings
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => setViewBookingEvent(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
