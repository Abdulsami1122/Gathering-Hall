"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { format, parseISO, isValid } from "date-fns";
import { reportApi, OwnerOverview } from "@/services/api/report.api";
import { useAuth } from "@/context/auth-context";
import { PermissionGuard } from "@/components/auth/permission-guard";
import { STAFF_PERMISSIONS } from "@/lib/permissions";
import { DateRangeFilter, DateFilterValue } from "@/components/ui/date-range-filter";
import { formatEventTypeLabel } from "@/lib/event-types";
import { MonthlyBarChart } from "@/components/ui/monthly-bar-chart";
import {
  formatKarachiHeaderDate,
  getKarachiToday,
  useKarachiMidnightReset,
} from "@/lib/karachiDate";
import { AlertCircle, Plus, ArrowUpRight, Sparkles } from "lucide-react";

export default function OwnerOverviewPage() {
  const { user, hasPermission, brandSettings } = useAuth();
  const canAccessDashboard = hasPermission(STAFF_PERMISSIONS.DASHBOARD_ACCESS);
  const canManageBookings = hasPermission(STAFF_PERMISSIONS.MANAGE_BOOKINGS);
  const [todayStr, setTodayStr] = useState<string>(() => getKarachiToday());
  const [dateFilter, setDateFilter] = useState<DateFilterValue>(() => {
    const t = getKarachiToday();
    return { startDate: t, endDate: t };
  });
  const [dateBasis, setDateBasis] = useState<"auto" | "event" | "created">("auto");

  // Automatically reset dashboard date filter to the new day when Asia/Karachi crosses midnight
  useKarachiMidnightReset((newToday) => {
    setTodayStr(newToday);
    setDateFilter({ startDate: newToday, endDate: newToday });
    setDateBasis("auto");
  });

  const hasDateFilter = Boolean(dateFilter.startDate || dateFilter.endDate);
  const isSingleDateFilter = Boolean(
    dateFilter.startDate && (!dateFilter.endDate || dateFilter.startDate === dateFilter.endDate)
  );

  const { data, isLoading, error, refetch } = useQuery<OwnerOverview>({
    queryKey: ["owner-overview", dateFilter.startDate || null, dateFilter.endDate || null],
    queryFn: async () => {
      const res = await reportApi.getOverview(
        hasDateFilter
          ? { startDate: dateFilter.startDate, endDate: dateFilter.endDate }
          : undefined
      );
      return res as OwnerOverview;
    },
    enabled: canAccessDashboard,
  });

  if (!canAccessDashboard) {
    return <PermissionGuard required={STAFF_PERMISSIONS.DASHBOARD_ACCESS} title="Dashboard Access Restricted">{null}</PermissionGuard>;
  }

  if (isLoading) {
    return (
      <div className="flex h-80 items-center justify-center">
        <div className="h-9 w-9 animate-spin rounded-full border-4 border-[#1e382b] border-t-transparent" />
      </div>
    );
  }

  if (error || !data) {
    const errMsg = error instanceof Error ? error.message : "Failed to load dashboard metrics.";
    const isSessionError =
      errMsg.toLowerCase().includes("session") ||
      errMsg.toLowerCase().includes("authentication") ||
      errMsg.toLowerCase().includes("log in");

    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-5 text-rose-800 animate-overview-in space-y-3">
        <h3 className="font-bold flex items-center gap-2">
          <AlertCircle className="h-5 w-5 text-rose-600" /> Failed to load dashboard metrics
        </h3>
        <p className="text-sm">{errMsg}</p>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => refetch()}
            className="rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-3.5 py-1.5 text-xs font-semibold text-white transition cursor-pointer"
          >
            Retry
          </button>
          {isSessionError && (
            <Link
              href="/login"
              className="rounded-lg border border-rose-300 bg-white hover:bg-rose-100 px-3.5 py-1.5 text-xs font-semibold text-rose-800 transition"
            >
              Sign In Again
            </Link>
          )}
        </div>
      </div>
    );
  }

  const cashActivity = data.cashActivity || {
    grossReceived: 0,
    refunded: 0,
    netCashReceived: 0,
    paymentsCount: 0,
    refundsCount: 0,
  };
  const createdActivity = data.createdActivity || {
    totalBookings: 0,
    confirmedBookings: 0,
    holdBookings: 0,
    totalBookingAmount: 0,
    amountCollected: 0,
    waivedAmount: 0,
    remainingBalance: 0,
    totalRefunded: 0,
    netIncome: 0,
    bookings: [],
  };

  const eventCountInRange = Number(data.totalBookings || 0);
  const createdCountInRange = Number(createdActivity.totalBookings || 0);
  const activeBasis: "event" | "created" = !hasDateFilter
    ? "event"
    : dateBasis !== "auto"
    ? dateBasis
    : eventCountInRange > 0
    ? "event"
    : createdCountInRange > 0
    ? "created"
    : "event";

  // Calculate standardized financial metrics:
  // Remaining Balance = Total Booking - Actual Payments - Waived Amount
  const amountCollected =
    activeBasis === "created" ? Number(createdActivity.amountCollected || 0) : Number(data.advanceReceived || 0);
  const waivedAmount =
    activeBasis === "created" ? Number(createdActivity.waivedAmount || 0) : Number(data.totalWaived || 0);
  const balanceDue =
    activeBasis === "created" ? Number(createdActivity.remainingBalance || 0) : Number(data.remainingPayments || 0);
  const totalBookingAmount =
    activeBasis === "created"
      ? Number(createdActivity.totalBookingAmount ?? amountCollected + waivedAmount + balanceDue)
      : Number(data.totalGrossRevenue ?? amountCollected + waivedAmount + balanceDue);
  const refundedInActiveView =
    activeBasis === "created" ? Number(createdActivity.totalRefunded || 0) : Number(data.totalRefunded || 0);
  const netIncomeInActiveView =
    activeBasis === "created"
      ? Number(createdActivity.netIncome ?? Math.max(0, amountCollected - refundedInActiveView))
      : Number(data.netIncome ?? Math.max(0, amountCollected - refundedInActiveView));

  const collectedPct =
    totalBookingAmount > 0
      ? Math.min(100, Math.max(0, Math.round((amountCollected / totalBookingAmount) * 100)))
      : 0;
  const waivedPct =
    totalBookingAmount > 0
      ? Math.min(100 - collectedPct, Math.max(0, Math.round((waivedAmount / totalBookingAmount) * 100)))
      : 0;
  const balancePct = Math.max(0, 100 - collectedPct - waivedPct);

  // Today's / Selected Date event logic (Asia/Karachi)
  const focusDateStr = isSingleDateFilter && dateFilter.startDate ? dateFilter.startDate : todayStr;
  const focusEvents = hasDateFilter
    ? data.upcomingEvents || []
    : (data.upcomingEvents || []).filter((e) => e.eventDate === todayStr);
  const todayCount = focusEvents.length;
  const todayEvent = focusEvents[0] || (hasDateFilter ? null : data.upcomingEvents?.[0] || null);
  const todayIsNight = todayEvent?.notes?.includes("[SESSION:NIGHT]");

  const activeRangeLabel = (() => {
    if (!hasDateFilter) return null;
    if (isSingleDateFilter && dateFilter.startDate) {
      const p = parseISO(dateFilter.startDate);
      return isValid(p) ? format(p, "dd MMM yyyy") : dateFilter.startDate;
    }
    const s = dateFilter.startDate ? parseISO(dateFilter.startDate) : null;
    const e = dateFilter.endDate ? parseISO(dateFilter.endDate) : null;
    return `${s && isValid(s) ? format(s, "dd MMM") : dateFilter.startDate || "..."} – ${
      e && isValid(e) ? format(e, "dd MMM yyyy") : dateFilter.endDate || "..."
    }`;
  })();

  // Next scheduled or filtered events
  const upcomingEvents = (data.upcomingEvents || []).slice(0, hasDateFilter ? 6 : 4);
  const createdRecords = (createdActivity.bookings || []).slice(0, 6);
  const shownRecords = activeBasis === "created" && hasDateFilter ? createdRecords : upcomingEvents;

  // Monthly Chart values (anchors around selected calendar month when active)
  const monthlyData =
    data.monthlyChart && data.monthlyChart.length > 0
      ? data.monthlyChart
      : [
          { month: "Jul", revenue: 0, bookings: 0 },
          { month: "Aug", revenue: 0, bookings: 0 },
          { month: "Sep", revenue: 0, bookings: 0 },
          { month: "Oct", revenue: 0, bookings: 0 },
          { month: "Nov", revenue: 0, bookings: 0 },
          { month: "Dec", revenue: 0, bookings: 0 },
        ];

  const chartAnchorMonthLabel = (() => {
    const anchor = dateFilter.endDate || dateFilter.startDate;
    if (!anchor) return "last 6 months";
    const parsed = parseISO(anchor);
    return isValid(parsed) ? `through ${format(parsed, "MMM yyyy")}` : "selected period";
  })();

  return (
    <div className="space-y-4 select-none font-sans">
      {/* ============================================================== */}
      {/* 1. TOP HEADER ROW (Compact & Animated)                         */}
      {/* ============================================================== */}
      <div
        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 animate-overview-in"
        style={{ animationDelay: "0ms" }}
      >
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#7a6f60]">
            {formatKarachiHeaderDate()}
          </p>
          <h1 className="font-serif text-2xl sm:text-3xl text-[#1f2421] tracking-tight mt-0.5 font-normal leading-tight">
            Welcome back, {user?.name || "Faraz"}
          </h1>
          <p className="text-xs text-[#7a6f60] font-normal mt-0.5">
            {hasDateFilter
              ? `Showing ${activeRangeLabel}: ${eventCountInRange} scheduled event(s) · ${createdCountInRange} booking(s) created · PKR ${Number(
                  cashActivity.netCashReceived || 0
                ).toLocaleString()} received.`
              : todayCount === 1
              ? `One event today. ${balanceDue > 0 ? `PKR ${balanceDue.toLocaleString()} is still to collect.` : "All payments cleared."}`
              : todayCount > 1
              ? `${todayCount} events today. ${balanceDue > 0 ? `PKR ${balanceDue.toLocaleString()} is still to collect.` : "All payments cleared."}`
              : `No events today. ${balanceDue > 0 ? `PKR ${balanceDue.toLocaleString()} is still to collect.` : "All payments up to date."}`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <DateRangeFilter
            value={dateFilter}
            onChange={setDateFilter}
            placeholder="Calendar"
            align="right"
          />
          {canManageBookings && (
            <Link
              href="/dashboard/bookings"
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-3.5 py-2 text-xs font-semibold text-white hover:-translate-y-0.5 transition-all duration-200 shadow-xs active:scale-[0.98]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New booking</span>
            </Link>
          )}
        </div>
      </div>

      {/* ============================================================== */}
      {/* 2. MAIN 2-COLUMN GRID (8-col Left, 4-col Right on Desktop)     */}
      {/* ============================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* LEFT COLUMN (7 COLS) */}
        <div className="lg:col-span-7 min-w-0 space-y-3">
          {/* Card 1: Money */}
          <div
            className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-3.5 sm:p-4 shadow-2xs hover:shadow-sm hover:border-[#d6cec3] transition-all duration-500 animate-overview-in"
            style={{ animationDelay: "130ms" }}
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="font-serif text-base sm:text-lg text-[#1f2421] font-normal leading-tight">Money</h2>
                  {hasDateFilter && (
                    <div className="inline-flex items-center rounded-lg border border-[#e5ded4] bg-white p-0.5 text-[10px] font-bold">
                      <button
                        type="button"
                        onClick={() => setDateBasis("event")}
                        className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                          activeBasis === "event"
                            ? "bg-[#1e382b] text-white"
                            : "text-[#7a6f60] hover:text-[#1f2421]"
                        }`}
                      >
                        Event Date ({eventCountInRange})
                      </button>
                      <button
                        type="button"
                        onClick={() => setDateBasis("created")}
                        className={`px-2 py-0.5 rounded-md transition cursor-pointer ${
                          activeBasis === "created"
                            ? "bg-[#1e382b] text-white"
                            : "text-[#7a6f60] hover:text-[#1f2421]"
                        }`}
                      >
                        Booked on Date ({createdCountInRange})
                      </button>
                    </div>
                  )}
                </div>
                <p className="text-[11px] text-[#7a6f60] font-normal mt-0.5">
                  {hasDateFilter
                    ? activeBasis === "created"
                      ? `Bookings created on ${activeRangeLabel} — Total vs Collected & Waived`
                      : `Events scheduled for ${activeRangeLabel} — Total vs Collected & Waived`
                    : "Total Booking Amount vs Collected & Waived"}
                </p>
              </div>
              <div className="text-left sm:text-right">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#7a6f60] block">
                  Total Booking Amount
                </span>
                <span className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-xl sm:text-2xl text-[#1f2421] leading-none">
                  PKR {totalBookingAmount.toLocaleString()}
                </span>
              </div>
            </div>

            {/* Segmented Progress Bar (Collected / Waived / Remaining) */}
            <div className="my-2.5 h-2.5 w-full rounded-full overflow-hidden flex bg-[#e5ded4]/40">
              {collectedPct > 0 && (
                <div
                  className="h-full bg-[#1e382b] animate-progress-expand transition-all duration-700"
                  style={{ width: `${collectedPct}%`, animationDelay: "260ms" }}
                />
              )}
              {waivedPct > 0 && (
                <div
                  className="h-full bg-amber-400 animate-progress-expand transition-all duration-700"
                  style={{ width: `${waivedPct}%`, animationDelay: "320ms" }}
                />
              )}
              {balancePct > 0 && totalBookingAmount > 0 && (
                <div
                  className="h-full animate-progress-expand transition-all duration-700"
                  style={{
                    width: `${balancePct}%`,
                    backgroundColor: "#c28e36",
                    backgroundImage:
                      "repeating-linear-gradient(45deg, rgba(255,255,255,0.2) 0, rgba(255,255,255,0.2) 6px, transparent 6px, transparent 12px)",
                    animationDelay: "380ms",
                  }}
                />
              )}
            </div>

            {/* Standardized 3-Column Breakdown Metrics (Actual Collected separate from Waived) */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3">
              <div className="flex items-center justify-between sm:block rounded-xl bg-white/60 sm:bg-transparent px-3 py-1.5 sm:p-0 border border-[#e5ded4]/60 sm:border-0">
                <div className="flex items-center gap-1.5 text-[11px] text-[#7a6f60] font-normal">
                  <span className="w-2 h-2 bg-[#1e382b] rounded-xs inline-block shrink-0" />
                  <span>Amount Collected</span>
                </div>
                <p className="font-bold text-xs sm:text-sm text-[#1e382b] sm:pl-3.5 tabular-nums">
                  PKR {amountCollected.toLocaleString()}
                </p>
                {refundedInActiveView > 0 && (
                  <p className="text-[10px] text-sky-800 sm:pl-3.5 font-medium">
                    Refunded: PKR {refundedInActiveView.toLocaleString()} · Net: PKR{" "}
                    {netIncomeInActiveView.toLocaleString()}
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between sm:block rounded-xl bg-white/60 sm:bg-transparent px-3 py-1.5 sm:p-0 border border-[#e5ded4]/60 sm:border-0">
                <div className="flex items-center gap-1.5 text-[11px] text-[#7a6f60] font-normal">
                  <span className="w-2 h-2 bg-amber-400 rounded-xs inline-block shrink-0" />
                  <span>Waived Amount</span>
                </div>
                <p className="font-bold text-xs sm:text-sm text-amber-800 sm:pl-3.5 tabular-nums">
                  PKR {waivedAmount.toLocaleString()}
                </p>
              </div>

              <div className="flex items-center justify-between sm:block rounded-xl bg-white/60 sm:bg-transparent px-3 py-1.5 sm:p-0 border border-[#e5ded4]/60 sm:border-0">
                <div className="flex items-center gap-1.5 text-[11px] text-[#7a6f60] font-normal">
                  <span className="w-2 h-2 bg-[#c28e36] rounded-xs inline-block shrink-0" />
                  <span>Remaining Balance</span>
                </div>
                <p className="font-bold text-xs sm:text-sm text-[#c28e36] sm:pl-3.5 tabular-nums">
                  PKR {balanceDue.toLocaleString()}
                </p>
              </div>
            </div>

            {/* Cash Received on Selected Date (Strictly by Payment Date) */}
            {hasDateFilter && (
              <div className="mt-3 rounded-xl border border-[#cce5d6] bg-[#eaf5ef]/75 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 text-[#1e382b]">
                  <span className="h-2 w-2 rounded-full bg-emerald-600 shrink-0" />
                  <span>
                    Cash received on <strong>{activeRangeLabel}</strong>{" "}
                    <span className="text-[#4a6b59] font-normal">(actual payment date, all bookings)</span>
                  </span>
                </div>
                <div className="flex items-center gap-2 font-bold tabular-nums">
                  <span className="text-sm text-[#1e382b]">
                    PKR {Number(cashActivity.netCashReceived || 0).toLocaleString()}
                  </span>
                  <span className="text-[11px] font-medium text-[#4a6b59]">
                    ({cashActivity.paymentsCount} {cashActivity.paymentsCount === 1 ? "payment" : "payments"}
                    {cashActivity.refunded > 0 ? ` · -PKR ${Number(cashActivity.refunded).toLocaleString()} refunded` : ""})
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Card 2: Income by month (Digital Curved Line Chart — Actual Received Payments Only) */}
          <div
            className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-3.5 sm:p-4 shadow-2xs hover:shadow-sm hover:border-[#d6cec3] transition-all duration-500 animate-overview-in"
            style={{ animationDelay: "240ms" }}
          >
            <div className="flex items-center justify-between mb-2">
              <div>
                <h2 className="font-serif text-base sm:text-lg text-[#1f2421] font-normal leading-tight">Income by month</h2>
                <p className="text-[11px] text-[#7a6f60] font-normal">
                  Actual payments received in PKR (excluding waived & unpaid), {chartAnchorMonthLabel}
                </p>
              </div>
            </div>

            <MonthlyBarChart data={monthlyData} heightClass="h-32 sm:h-36" />
          </div>

          {/* Card 3: Split 2-Column Overview (Venue & Total Bookings) */}
          <div
            className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-3.5 sm:p-4 grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#e5ded4] shadow-2xs hover:shadow-sm hover:border-[#d6cec3] transition-all duration-500 animate-overview-in"
            style={{ animationDelay: "350ms" }}
          >
            <div className="pb-2.5 sm:pb-0 sm:pr-4 min-w-0">
              <p className="font-serif text-lg sm:text-xl text-[#1f2421] font-normal truncate leading-tight">
                {brandSettings.hallName || "Chamkani Hall"}
              </p>
              <p className="text-[11px] text-[#7a6f60] font-normal mt-0.5">Managed Venue (Hall Profile)</p>
            </div>
            <div className="pt-2.5 sm:pt-0 sm:pl-5 min-w-0">
              <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-lg sm:text-xl text-[#1f2421] leading-tight">
                {activeBasis === "created" && hasDateFilter ? createdCountInRange : data.totalBookings || 0}
              </p>
              <p className="text-[11px] text-[#7a6f60] font-normal mt-0.5">
                {activeBasis === "created" && hasDateFilter
                  ? `Booked on date · ${createdActivity.confirmedBookings} confirmed · ${createdActivity.holdBookings} on hold`
                  : `Bookings in total · ${data.confirmedBookings || 0} confirmed · ${data.holdBookings || 0} on hold`}
              </p>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (5 COLS) */}
        <div className="lg:col-span-5 min-w-0 space-y-3 flex flex-col">
          {/* Card 1: TODAY (Deep Racing Green with Amber button) */}
          <div
            className="rounded-2xl bg-[#1e382b] text-white p-4 sm:p-5 space-y-3 shadow-sm hover:shadow-md transition-all duration-500 animate-overview-in"
            style={{ animationDelay: "190ms" }}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] tracking-widest font-bold uppercase text-[#c28e36]">
                {hasDateFilter ? (isSingleDateFilter ? `DATE: ${activeRangeLabel}` : "SELECTED PERIOD") : "TODAY"}
              </span>
              <span className="inline-flex items-center gap-1.5 text-[10px] font-medium text-white/75">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                {todayEvent ? `${todayCount} ${todayCount === 1 ? "Event" : "Events"}` : "Open"}
              </span>
            </div>

            {todayEvent ? (
              <div className="space-y-2.5">
                <div>
                  <h3 className="font-serif text-xl sm:text-2xl text-white leading-tight font-normal">
                    {formatEventTypeLabel(todayEvent.eventType || "BARAT")}, {todayEvent.customerName}
                  </h3>
                  <p className="text-xs text-white/70 font-normal mt-0.5">
                    {todayEvent.hall?.name || brandSettings.hallName || "Chamkani Hall"}
                    {hasDateFilter && todayEvent.eventDate ? ` • ${todayEvent.eventDate}` : ""}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] text-white capitalize">
                    {todayIsNight ? "Night session" : "Day session"}
                  </span>
                  <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] text-white">
                    {formatEventTypeLabel(todayEvent.eventType || "BARAT")}
                  </span>
                </div>

                {canManageBookings && (
                  <Link
                    href="/dashboard/bookings"
                    className="flex items-center justify-center gap-1.5 w-full text-center rounded-xl bg-[#c28e36] hover:bg-[#b07d2c] text-[#1f2421] font-bold py-2 text-xs sm:text-sm transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.98] shadow-xs"
                  >
                    <span>Open booking</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            ) : (
              <div className="space-y-2.5">
                <div>
                  <h3 className="font-serif text-xl sm:text-2xl text-white leading-tight font-normal">
                    {hasDateFilter ? "No events found" : "No events today"}
                  </h3>
                  <p className="text-xs text-white/70 font-normal mt-0.5">
                    {hasDateFilter
                      ? `No bookings scheduled for ${activeRangeLabel}.`
                      : "Your hall is currently available today."}
                  </p>
                  {hasDateFilter && (createdCountInRange > 0 || cashActivity.paymentsCount > 0) && (
                    <p className="text-[11px] text-[#f2d08a] font-medium mt-1.5">
                      {createdCountInRange} booking(s) created · PKR {Number(cashActivity.netCashReceived || 0).toLocaleString()} received on this date
                    </p>
                  )}
                </div>
                {canManageBookings && (
                  <Link
                    href={`/dashboard/bookings`}
                    className="flex items-center justify-center gap-1.5 w-full text-center rounded-xl bg-[#c28e36] hover:bg-[#b07d2c] text-[#1f2421] font-bold py-2 text-xs sm:text-sm transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.98] shadow-xs"
                  >
                    <span>{hasDateFilter ? "View all bookings" : "Check bookings"}</span>
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Link>
                )}
              </div>
            )}
          </div>

          {/* Card 2: Upcoming / Filtered Events & Created Records */}
          <div
            className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-4 sm:p-5 space-y-3 shadow-2xs hover:shadow-sm hover:border-[#d6cec3] transition-all duration-500 flex-1 flex flex-col animate-overview-in"
            style={{ animationDelay: "300ms" }}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-serif text-lg text-[#1f2421] font-normal leading-tight">
                  {hasDateFilter
                    ? activeBasis === "created"
                      ? "Bookings Created"
                      : "Date Records"
                    : "Upcoming"}
                </h3>
                <p className="text-[11px] text-[#7a6f60] font-normal">
                  {hasDateFilter
                    ? activeBasis === "created"
                      ? `Created on ${activeRangeLabel}`
                      : `Scheduled on ${activeRangeLabel}`
                    : "Next scheduled events"}
                </p>
              </div>
              {canManageBookings && (
                <Link
                  href="/dashboard/bookings"
                  className="text-xs font-bold text-[#1f2421] underline hover:text-[#1e382b] transition-colors shrink-0"
                >
                  All bookings
                </Link>
              )}
            </div>

            <div className="border-t border-[#e5ded4]" />

            <div className={shownRecords.length > 0 ? "space-y-2 flex-1 flex flex-col justify-start" : "flex-1 flex flex-col justify-center"}>
              {shownRecords.length > 0 ? (
                shownRecords.map((evt, idx) => {
                  let parsedDate = new Date();
                  try {
                    const p = parseISO(evt.eventDate);
                    if (isValid(p)) parsedDate = p;
                  } catch {
                    // fallback
                  }
                  const isNight = evt.notes?.includes("[SESSION:NIGHT]");

                  return (
                    <div
                      key={evt.id}
                      className="flex items-center justify-between gap-3 p-1.5 -mx-1.5 rounded-xl hover:bg-white/80 transition-all duration-300 animate-overview-in"
                      style={{ animationDelay: `${360 + idx * 80}ms` }}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-11 h-11 rounded-xl border border-[#e5ded4] bg-white flex flex-col items-center justify-center shrink-0 shadow-2xs">
                          <span className="font-bold text-sm text-[#1f2421] leading-none">
                            {format(parsedDate, "d")}
                          </span>
                          <span className="text-[9px] font-bold uppercase text-[#7a6f60] mt-0.5 leading-none">
                            {format(parsedDate, "MMM")}
                          </span>
                        </div>
                        <div className="min-w-0 flex-1">
                          <p className="text-xs sm:text-sm font-bold text-[#1f2421] truncate">{evt.customerName}</p>
                          <p className="text-[11px] text-[#7a6f60] truncate mt-0.5">
                            {evt.hall?.name || brandSettings.hallName || "Chamkani Hall"} · {isNight ? "Night" : "Day"} ·{" "}
                            {formatEventTypeLabel(evt.eventType || "BARAT")}
                            {activeBasis === "created" && evt.eventDate ? ` · Event: ${evt.eventDate}` : ""}
                          </p>
                        </div>
                      </div>
                      {activeBasis === "created" && (
                        <div className="text-right shrink-0">
                          <p className="text-xs font-bold text-[#1e382b] tabular-nums">
                            PKR {Number(evt.totalPaid ?? evt.advanceAmount ?? 0).toLocaleString()}
                          </p>
                          <p className="text-[10px] text-[#7a6f60] tabular-nums">
                            of {Number(evt.totalAmount || 0).toLocaleString()}
                          </p>
                        </div>
                      )}
                    </div>
                  );
                })
              ) : (
                <div className="py-6 text-center space-y-1.5">
                  <div className="mx-auto h-8 w-8 rounded-full bg-[#ebe3d7]/70 flex items-center justify-center text-[#7a6f60]">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <p className="text-xs font-medium text-[#7a6f60]">
                    {hasDateFilter
                      ? activeBasis === "created"
                        ? `No bookings created on ${activeRangeLabel}.`
                        : `No bookings scheduled for ${activeRangeLabel}.`
                      : "No upcoming events scheduled yet."}
                  </p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
