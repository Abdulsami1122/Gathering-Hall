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
import { DashboardDetailModal, DashboardCardKey } from "@/components/dashboard/dashboard-detail-modal";
import {
  getKarachiToday,
  useKarachiMidnightReset,
} from "@/lib/karachiDate";
import {
  AlertCircle,
  ArrowUpRight,
  CalendarCheck2,
  CalendarDays,
  Clock,
  CreditCard,
  Eye,
  EyeOff,
  Info,
  Plus,
  Receipt,
  RotateCcw,
  Sparkles,
  Tag,
  Wallet,
} from "lucide-react";

const EMPTY_DASHBOARD_CARDS = [
  { label: "GROSS BOOKING", icon: CreditCard, badgeBg: "bg-emerald-50 text-emerald-600 border-emerald-200/70" },
  { label: "CASH RECEIVED", icon: Receipt, badgeBg: "bg-teal-50 text-teal-600 border-teal-200/70" },
  { label: "WAIVED / DISCOUNTS", icon: Tag, badgeBg: "bg-rose-50 text-rose-500 border-rose-200/70" },
  { label: "REMAINING BALANCE", icon: Clock, badgeBg: "bg-amber-50 text-amber-600 border-amber-200/70" },
  { label: "REFUNDS ISSUED", icon: RotateCcw, badgeBg: "bg-orange-50 text-orange-600 border-orange-200/70" },
  { label: "TOTAL BOOKINGS", icon: CalendarCheck2, badgeBg: "bg-indigo-50 text-indigo-600 border-indigo-200/70" },
  { label: "UPCOMING EVENTS", icon: CalendarDays, badgeBg: "bg-sky-50 text-sky-600 border-sky-200/70" },
  { label: "EXPENSES", icon: Wallet, badgeBg: "bg-pink-50 text-rose-600 border-pink-200/70" },
];

export default function OwnerOverviewPage() {
  const { hasPermission, brandSettings } = useAuth();
  const canAccessDashboard = hasPermission(STAFF_PERMISSIONS.DASHBOARD_ACCESS);
  const canManageBookings = hasPermission(STAFF_PERMISSIONS.MANAGE_BOOKINGS);
  const [todayStr, setTodayStr] = useState<string>(() => getKarachiToday());
  const [dateFilter, setDateFilter] = useState<DateFilterValue>(() => {
    const today = getKarachiToday();
    return { startDate: today, endDate: today };
  });
  const [dateBasis, setDateBasis] = useState<"auto" | "event" | "created">("auto");
  const [activeTab, setActiveTab] = useState<"overview" | "graph">("overview");
  const [hideData, setHideData] = useState(false);
  const [selectedCard, setSelectedCard] = useState<DashboardCardKey | null>(null);

  // Automatically reset dashboard date filter to the new day when Asia/Karachi crosses midnight
  useKarachiMidnightReset((newToday) => {
    setTodayStr(newToday);
    setDateFilter((current) =>
      current.startDate || current.endDate
        ? { startDate: newToday, endDate: newToday }
        : current
    );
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
    enabled: canAccessDashboard && hasDateFilter,
  });

  if (!canAccessDashboard) {
    return <PermissionGuard required={STAFF_PERMISSIONS.DASHBOARD_ACCESS} title="Dashboard Access Restricted">{null}</PermissionGuard>;
  }

  if (!hasDateFilter) {
    return (
      <div className="space-y-4 select-none font-sans">
        <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 animate-overview-in">
          <div className="flex flex-wrap items-center gap-3 sm:gap-4">
            <h1 className="text-xl sm:text-2xl font-bold text-[#1f2421] tracking-tight leading-none">
              Dashboard
            </h1>
            <div className="inline-flex items-center rounded-xl border border-[#e5ded4] bg-[#ebe3d7]/75 p-1">
              <button
                type="button"
                onClick={() => setActiveTab("overview")}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  activeTab === "overview"
                    ? "bg-white text-[#1f2421] shadow-2xs"
                    : "text-[#6c675f] hover:text-[#1f2421]"
                }`}
              >
                Overview
              </button>
              <button
                type="button"
                onClick={() => setActiveTab("graph")}
                className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                  activeTab === "graph"
                    ? "bg-white text-[#1f2421] shadow-2xs"
                    : "text-[#6c675f] hover:text-[#1f2421]"
                }`}
              >
                Graph
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <DateRangeFilter
              value={dateFilter}
              onChange={setDateFilter}
              placeholder="Select date"
              align="right"
            />
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-xl border border-[#c7c9f8] bg-[#f0f1fa] px-3 py-2"
            >
              <Info className="h-5 w-5 shrink-0 text-[#24252b]" />
              <div>
                <p className="text-xs font-semibold text-[#24252b]">Pick a date range</p>
                <p className="text-[11px] text-[#494a50]">
                  Figures will show here once a date range is selected.
                </p>
              </div>
            </div>
            {canManageBookings && (
              <Link
                href="/dashboard/bookings"
                className="inline-flex items-center gap-1.5 rounded-xl bg-[#1e382b] hover:bg-[#162a20] px-3.5 py-2 text-xs font-semibold text-white transition-all duration-200 shadow-xs active:scale-[0.98]"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>New booking</span>
              </Link>
            )}
          </div>
        </div>

        <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-3.5 sm:p-4 shadow-2xs animate-overview-in">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {EMPTY_DASHBOARD_CARDS.map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.label}
                  className="rounded-xl border border-[#e5ded4] bg-white p-4 shadow-[0_1px_2px_rgba(60,48,28,0.04)] min-h-[112px] flex flex-col justify-between"
                >
                  <div className="flex items-start justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#5c554b] leading-snug">
                      {card.label}
                    </span>
                    <span className={`h-8 w-8 rounded-lg border flex items-center justify-center shrink-0 ${card.badgeBg}`}>
                      <Icon className="h-4 w-4" />
                    </span>
                  </div>
                  <p className="mt-2.5 text-xl font-bold text-[#1f2421] tabular-nums tracking-tight leading-tight">
                    —
                  </p>
                </div>
              );
            })}
          </div>
        </div>

      </div>
    );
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

  const formatPkr = (amount: number) =>
    hideData ? "PKR •••••" : `PKR ${Number(amount || 0).toLocaleString()}`;
  const formatCount = (count: number) => (hideData ? "••" : count.toLocaleString());

  const confirmedCount =
    activeBasis === "created" && hasDateFilter
      ? Number(createdActivity.confirmedBookings || 0)
      : Number(data.confirmedBookings || 0);
  const holdCount =
    activeBasis === "created" && hasDateFilter
      ? Number(createdActivity.holdBookings || 0)
      : Number(data.holdBookings || 0);
  const bookingsCount =
    activeBasis === "created" && hasDateFilter
      ? createdCountInRange
      : Number(data.totalBookings || 0);
  const pendingRefundAmount = Number(data.pendingRefundAmount || 0);

  const kpiCards: Array<{
    key: DashboardCardKey;
    label: string;
    value: string;
    sub: string;
    icon: typeof CreditCard;
    badgeBg: string;
  }> = [
    {
      key: "gross-booking",
      label: "GROSS BOOKING",
      value: formatPkr(totalBookingAmount),
      sub: `${formatCount(confirmedCount)} Confirmed · ${formatCount(holdCount)} Hold`,
      icon: CreditCard,
      badgeBg: "bg-emerald-50 text-emerald-600 border-emerald-200/70",
    },
    {
      key: "cash-received",
      label: "CASH RECEIVED",
      value: formatPkr(Number(cashActivity.netCashReceived || 0)),
      sub: `${formatCount(cashActivity.paymentsCount)} payment(s) · ${hasDateFilter ? activeRangeLabel : "All dates"}`,
      icon: Receipt,
      badgeBg: "bg-teal-50 text-teal-600 border-teal-200/70",
    },
    {
      key: "waived",
      label: "WAIVED / DISCOUNTS",
      value: formatPkr(waivedAmount),
      sub: "Waivers applied to bookings",
      icon: Tag,
      badgeBg: "bg-rose-50 text-rose-500 border-rose-200/70",
    },
    {
      key: "remaining-balance",
      label: "REMAINING BALANCE",
      value: formatPkr(balanceDue),
      sub: "Receivable from customers",
      icon: Clock,
      badgeBg: "bg-amber-50 text-amber-600 border-amber-200/70",
    },
    {
      key: "refunds",
      label: "REFUNDS ISSUED",
      value: formatPkr(refundedInActiveView),
      sub: `Pending: ${formatPkr(pendingRefundAmount)}`,
      icon: RotateCcw,
      badgeBg: "bg-orange-50 text-orange-600 border-orange-200/70",
    },
    {
      key: "total-bookings",
      label: "TOTAL BOOKINGS",
      value: formatCount(bookingsCount),
      sub: `Confirmed: ${formatCount(confirmedCount)} · Hold: ${formatCount(holdCount)}`,
      icon: CalendarCheck2,
      badgeBg: "bg-indigo-50 text-indigo-600 border-indigo-200/70",
    },
    {
      key: "upcoming-events",
      label: "UPCOMING EVENTS",
      value: formatCount(Number(data.upcomingBookings || 0)),
      sub: `Today: ${formatCount(Number(data.todayBookings || 0))} · ${brandSettings.hallName || "Hall"}`,
      icon: CalendarDays,
      badgeBg: "bg-sky-50 text-sky-600 border-sky-200/70",
    },
    {
      key: "expenses",
      label: "EXPENSES",
      value: formatPkr(0),
      sub: "Venue & event expenses",
      icon: Wallet,
      badgeBg: "bg-pink-50 text-rose-600 border-rose-200/70",
    },
  ];

  return (
    <div className="space-y-4 select-none font-sans">
      {/* ============================================================== */}
      {/* 1. CLEAN READABLE DASHBOARD HEADER                             */}
      {/* ============================================================== */}
      <div
        className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-3 animate-overview-in"
        style={{ animationDelay: "0ms" }}
      >
        <div className="flex flex-wrap items-center gap-3 sm:gap-4">
          <h1 className="text-xl sm:text-2xl font-bold text-[#1f2421] tracking-tight leading-none">
            Dashboard
          </h1>

          {/* Overview | Graph Segmented Switcher */}
          <div className="inline-flex items-center rounded-xl border border-[#e5ded4] bg-[#ebe3d7]/75 p-1">
            <button
              type="button"
              onClick={() => setActiveTab("overview")}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                activeTab === "overview"
                  ? "bg-white text-[#1f2421] shadow-2xs"
                  : "text-[#6c675f] hover:text-[#1f2421]"
              }`}
            >
              Overview
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("graph")}
              className={`px-3 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                activeTab === "graph"
                  ? "bg-white text-[#1f2421] shadow-2xs"
                  : "text-[#6c675f] hover:text-[#1f2421]"
              }`}
            >
              Graph
            </button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <DateRangeFilter
            value={dateFilter}
            onChange={setDateFilter}
            placeholder="Select date"
            align="right"
          />

          <button
            type="button"
            onClick={() => setHideData((v) => !v)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[#d6cec3] bg-white hover:bg-[#faf7f2] px-3 py-2 text-xs font-semibold text-[#1f2421] transition cursor-pointer"
          >
            {hideData ? (
              <Eye className="h-3.5 w-3.5 text-[#6c675f]" />
            ) : (
              <EyeOff className="h-3.5 w-3.5 text-[#6c675f]" />
            )}
            <span>{hideData ? "Show data" : "Hide data"}</span>
          </button>

          {canManageBookings && (
            <Link
              href="/dashboard/bookings"
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#1e382b] hover:bg-[#162a20] px-3.5 py-2 text-xs font-semibold text-white transition-all duration-200 shadow-xs active:scale-[0.98]"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>New booking</span>
            </Link>
          )}
        </div>
      </div>

      {/* ============================================================== */}
      {/* 2. OVERVIEW KPI GRID + RECORDS OR GRAPH TAB                    */}
      {/* ============================================================== */}
      {activeTab === "overview" ? (
        <div className="space-y-4">
          {/* Outer KPI Frame matching reference grid */}
          <div
            className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-3.5 sm:p-4 shadow-2xs animate-overview-in"
            style={{ animationDelay: "80ms" }}
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {kpiCards.map((card) => {
                const Icon = card.icon;
                return (
                  <button
                    key={card.key}
                    type="button"
                    onClick={() => setSelectedCard(card.key)}
                    className="group text-left rounded-xl border border-[#e5ded4] bg-white p-4 shadow-[0_1px_2px_rgba(60,48,28,0.04)] hover:border-[#1e382b]/35 hover:shadow-sm transition-all flex flex-col justify-between min-h-[112px] cursor-pointer active:scale-[0.99]"
                  >
                    <div className="flex items-start justify-between gap-2 w-full">
                      <span className="text-[11px] font-bold uppercase tracking-wider text-[#5c554b] leading-snug">
                        {card.label}
                      </span>
                      <span
                        className={`h-8 w-8 rounded-lg border flex items-center justify-center shrink-0 ${card.badgeBg}`}
                      >
                        <Icon className="h-4 w-4" />
                      </span>
                    </div>

                    <div className="mt-2.5 w-full">
                      <p className="text-xl font-bold text-[#1f2421] tabular-nums tracking-tight leading-tight">
                        {card.value}
                      </p>
                      <div className="mt-1 flex items-center justify-between gap-2">
                        <p className="text-[11.5px] font-medium text-[#7a6f60] truncate" title={card.sub}>
                          {card.sub}
                        </p>
                        <span className="inline-flex items-center gap-0.5 text-[11px] font-semibold text-[#1e382b] group-hover:underline shrink-0">
                          View
                          <ArrowUpRight className="h-3 w-3 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Below-grid readable summary row: Today Highlight + Date Records */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
            {/* TODAY / SELECTED PERIOD */}
            <div
              className="lg:col-span-5 rounded-2xl bg-[#1e382b] text-white p-4 sm:p-5 flex flex-col justify-between space-y-3 shadow-sm animate-overview-in"
              style={{ animationDelay: "140ms" }}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] tracking-widest font-bold uppercase text-[#c28e36]">
                    {hasDateFilter
                      ? isSingleDateFilter
                        ? `DATE: ${activeRangeLabel}`
                        : "SELECTED PERIOD"
                      : "TODAY"}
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
                      <p className="text-xs text-white/75 font-normal mt-0.5">
                        {todayEvent.hall?.name || brandSettings.hallName || "My Hall"}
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
                  </div>
                ) : (
                  <div>
                    <h3 className="font-serif text-xl sm:text-2xl text-white leading-tight font-normal">
                      {hasDateFilter ? "No events found" : "No events today"}
                    </h3>
                    <p className="text-xs text-white/75 font-normal mt-0.5">
                      {hasDateFilter
                        ? `No bookings scheduled for ${activeRangeLabel}.`
                        : "Your hall is currently available today."}
                    </p>
                    {hasDateFilter && (createdCountInRange > 0 || cashActivity.paymentsCount > 0) && (
                      <p className="text-[11px] text-[#f2d08a] font-medium mt-1.5">
                        {createdCountInRange} booking(s) created · {formatPkr(Number(cashActivity.netCashReceived || 0))} received on this date
                      </p>
                    )}
                  </div>
                )}
              </div>

              {canManageBookings && (
                <Link
                  href="/dashboard/bookings"
                  className="flex items-center justify-center gap-1.5 w-full text-center rounded-xl bg-[#c28e36] hover:bg-[#b07d2c] text-[#1f2421] font-bold py-2 text-xs sm:text-sm transition-all duration-200 shadow-xs"
                >
                  <span>{todayEvent ? "Open booking" : hasDateFilter ? "View all bookings" : "Check bookings"}</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              )}
            </div>

            {/* Upcoming / Filtered Events & Created Records */}
            <div
              className="lg:col-span-7 rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-4 sm:p-5 space-y-3 shadow-2xs flex flex-col animate-overview-in"
              style={{ animationDelay: "180ms" }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-bold text-[#1f2421] leading-tight">
                    {hasDateFilter
                      ? activeBasis === "created"
                        ? "Bookings Created"
                        : "Date Records"
                      : "Upcoming Events"}
                  </h3>
                  <p className="text-xs text-[#6c675f] font-normal">
                    {hasDateFilter
                      ? activeBasis === "created"
                        ? `Created on ${activeRangeLabel}`
                        : `Scheduled on ${activeRangeLabel}`
                      : "Next scheduled hall bookings"}
                  </p>
                </div>

                <div className="flex items-center gap-2">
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

                  {canManageBookings && (
                    <Link
                      href="/dashboard/bookings"
                      className="text-xs font-bold text-[#1e382b] hover:underline transition-colors shrink-0"
                    >
                      All bookings
                    </Link>
                  )}
                </div>
              </div>

              <div className="border-t border-[#e5ded4]" />

              <div className={shownRecords.length > 0 ? "space-y-2 flex-1 flex flex-col justify-start" : "flex-1 flex flex-col justify-center"}>
                {shownRecords.length > 0 ? (
                  shownRecords.map((evt) => {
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
                        className="flex items-center justify-between gap-3 p-2 rounded-xl bg-white border border-[#e5ded4]/80 hover:border-[#d6cec3] transition"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-lg border border-[#e5ded4] bg-[#faf7f2] flex flex-col items-center justify-center shrink-0">
                            <span className="font-bold text-xs text-[#1f2421] leading-none">
                              {format(parsedDate, "d")}
                            </span>
                            <span className="text-[9px] font-bold uppercase text-[#7a6f60] mt-0.5 leading-none">
                              {format(parsedDate, "MMM")}
                            </span>
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="text-xs sm:text-sm font-bold text-[#1f2421] truncate">
                              {evt.customerName}
                            </p>
                            <p className="text-[11px] text-[#6c675f] truncate mt-0.5">
                              {evt.hall?.name || brandSettings.hallName || "My Hall"} · {isNight ? "Night" : "Day"} ·{" "}
                              {formatEventTypeLabel(evt.eventType || "BARAT")}
                              {activeBasis === "created" && evt.eventDate ? ` · Event: ${evt.eventDate}` : ""}
                            </p>
                          </div>
                        </div>
                        {activeBasis === "created" && (
                          <div className="text-right shrink-0">
                            <p className="text-xs font-bold text-[#1e382b] tabular-nums">
                              {formatPkr(Number(evt.totalPaid ?? evt.advanceAmount ?? 0))}
                            </p>
                            <p className="text-[10px] text-[#7a6f60] tabular-nums">
                              of {formatPkr(Number(evt.totalAmount || 0))}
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
      ) : (
        <div className="space-y-4">
          {/* Graph View: Monthly Income Bar Chart */}
          <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-4 sm:p-5 shadow-2xs animate-overview-in">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-[#1f2421] leading-tight">
                  Income by month
                </h2>
                <p className="text-xs text-[#6c675f] font-normal mt-0.5">
                  Actual payments received in PKR (excluding waived &amp; unpaid), {chartAnchorMonthLabel}
                </p>
              </div>
              <span className="text-sm font-bold text-[#1e382b] tabular-nums">
                Monthly: {formatPkr(Number(data.monthlyIncome || 0))}
              </span>
            </div>

            <MonthlyBarChart data={monthlyData} heightClass="h-52 sm:h-64" />
          </div>

          {/* Money Collection Ratio Bar */}
          <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-4 sm:p-5 shadow-2xs animate-overview-in">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
              <div>
                <h3 className="text-base font-bold text-[#1f2421]">Collection &amp; Waiver Breakdown</h3>
                <p className="text-xs text-[#6c675f]">
                  Total Booking Amount vs Amount Collected, Waived &amp; Remaining Balance
                </p>
              </div>
              <span className="text-lg font-bold text-[#1f2421] tabular-nums">
                {formatPkr(totalBookingAmount)}
              </span>
            </div>

            <div className="my-3 h-3 w-full rounded-full overflow-hidden flex bg-[#e5ded4]/50">
              {collectedPct > 0 && (
                <div className="h-full bg-[#1e382b] transition-all duration-700" style={{ width: `${collectedPct}%` }} />
              )}
              {waivedPct > 0 && (
                <div className="h-full bg-amber-400 transition-all duration-700" style={{ width: `${waivedPct}%` }} />
              )}
              {balancePct > 0 && totalBookingAmount > 0 && (
                <div
                  className="h-full transition-all duration-700"
                  style={{
                    width: `${balancePct}%`,
                    backgroundColor: "#c28e36",
                  }}
                />
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-3">
              <div className="rounded-xl bg-white border border-[#e5ded4] p-3">
                <span className="text-[11px] font-bold uppercase text-[#6c675f]">Amount Collected</span>
                <p className="text-base font-bold text-[#1e382b] tabular-nums mt-0.5">{formatPkr(amountCollected)}</p>
              </div>
              <div className="rounded-xl bg-white border border-[#e5ded4] p-3">
                <span className="text-[11px] font-bold uppercase text-[#6c675f]">Waived Amount</span>
                <p className="text-base font-bold text-amber-800 tabular-nums mt-0.5">{formatPkr(waivedAmount)}</p>
              </div>
              <div className="rounded-xl bg-white border border-[#e5ded4] p-3">
                <span className="text-[11px] font-bold uppercase text-[#6c675f]">Remaining Balance</span>
                <p className="text-base font-bold text-[#c28e36] tabular-nums mt-0.5">{formatPkr(balanceDue)}</p>
              </div>
            </div>
          </div>
        </div>
      )}

      <DashboardDetailModal
        cardKey={selectedCard}
        onClose={() => setSelectedCard(null)}
        initialDateFilter={dateFilter}
        dateBasis={activeBasis}
        todayStr={todayStr}
      />
    </div>
  );
}
