"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { format, parseISO, isValid } from "date-fns";
import { reportApi, OwnerOverview } from "@/services/api/report.api";
import { useAuth } from "@/context/auth-context";
import { AlertCircle, CalendarDays, Plus, ArrowUpRight, Sparkles } from "lucide-react";

export default function OwnerOverviewPage() {
  const { user, brandSettings } = useAuth();

  const { data, isLoading, error } = useQuery<OwnerOverview>({
    queryKey: ["owner-overview"],
    queryFn: async () => {
      const res = await reportApi.getOverview();
      return res as OwnerOverview;
    },
  });

  if (isLoading) {
    return (
      <div className="flex h-80 items-center justify-center">
        <div className="h-9 w-9 animate-spin rounded-full border-4 border-[#1e382b] border-t-transparent" />
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50/70 p-5 text-rose-700 animate-overview-in">
        <h3 className="font-bold flex items-center gap-2">
          <AlertCircle className="h-5 w-5 text-rose-600" /> Failed to load dashboard metrics
        </h3>
        <p className="text-sm mt-1">Please ensure your backend server and PostgreSQL connection are running.</p>
      </div>
    );
  }

  // Calculate financial and event metrics
  const advanceCollected = Number(data.advanceReceived || 0);
  const balanceDue = Number(data.remainingPayments || 0);
  const totalBooked = advanceCollected + balanceDue;

  const advancePct =
    totalBooked > 0 ? Math.min(100, Math.max(0, Math.round((advanceCollected / totalBooked) * 100))) : 0;
  const balancePct = 100 - advancePct;

  // Today's event logic
  const todayStr = format(new Date(), "yyyy-MM-dd");
  const todayEvents = (data.upcomingEvents || []).filter((e) => e.eventDate === todayStr);
  const todayCount = todayEvents.length;
  const todayEvent = todayEvents[0] || data.upcomingEvents?.[0] || null;
  const todayIsNight = todayEvent?.notes?.includes("[SESSION:NIGHT]");

  // Next scheduled events
  const upcomingEvents = (data.upcomingEvents || []).slice(0, 4);

  // Monthly Chart values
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

  const maxMonthRev = Math.max(...monthlyData.map((m) => m.revenue || 0), 1);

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
            {format(new Date(), "EEEE, d MMMM yyyy")}
          </p>
          <h1 className="font-serif text-2xl sm:text-3xl text-[#1f2421] tracking-tight mt-0.5 font-normal leading-tight">
            Welcome back, {user?.name || "Faraz"}
          </h1>
          <p className="text-xs text-[#7a6f60] font-normal mt-0.5">
            {todayCount === 1
              ? `One event today. ${balanceDue > 0 ? `PKR ${balanceDue.toLocaleString()} is still to collect.` : "All payments cleared."}`
              : todayCount > 1
              ? `${todayCount} events today. ${balanceDue > 0 ? `PKR ${balanceDue.toLocaleString()} is still to collect.` : "All payments cleared."}`
              : `No events today. ${balanceDue > 0 ? `PKR ${balanceDue.toLocaleString()} is still to collect.` : "All payments up to date."}`}
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <Link
            href="/dashboard/calendar"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#d6cec3] bg-white px-3.5 py-2 text-xs font-semibold text-[#1f2421] hover:bg-[#faf7f2] hover:-translate-y-0.5 transition-all duration-200 shadow-xs active:scale-[0.98]"
          >
            <CalendarDays className="h-3.5 w-3.5 text-[#7a6f60]" />
            <span>Calendar</span>
          </Link>
          <Link
            href="/dashboard/bookings"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-3.5 py-2 text-xs font-semibold text-white hover:-translate-y-0.5 transition-all duration-200 shadow-xs active:scale-[0.98]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New booking</span>
          </Link>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 2. MAIN 2-COLUMN GRID (8-col Left, 4-col Right on Desktop)     */}
      {/* ============================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* LEFT COLUMN (8 COLS) */}
        <div className="lg:col-span-8 space-y-4">
          {/* Card 1: Money */}
          <div
            className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-4 sm:p-5 shadow-2xs hover:shadow-sm hover:border-[#d6cec3] transition-all duration-500 animate-overview-in"
            style={{ animationDelay: "130ms" }}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="font-serif text-lg text-[#1f2421] font-normal leading-tight">Money</h2>
                <p className="text-[11px] text-[#7a6f60] font-normal">
                  Confirmed bookings (cash received vs remaining)
                </p>
              </div>
              <div className="text-right">
                <div className="flex items-baseline justify-end gap-2">
                  <span className="font-serif text-2xl sm:text-3xl text-[#1f2421] font-normal leading-none">
                    PKR {totalBooked.toLocaleString()}
                  </span>
                  <span className="text-[11px] text-[#7a6f60] font-normal">net booked</span>
                </div>
                {Number(data.totalWaived || 0) > 0 && (
                  <p className="text-[10px] text-amber-700 font-semibold mt-0.5">
                    Waived discounts: PKR {Number(data.totalWaived).toLocaleString()} (excluded from cash)
                  </p>
                )}
              </div>
            </div>

            {/* Segmented Progress Bar */}
            <div className="my-3.5 h-3 w-full rounded-full overflow-hidden flex bg-[#e5ded4]/40">
              {advancePct > 0 && (
                <div
                  className="h-full bg-[#1e382b] animate-progress-expand transition-all duration-700"
                  style={{ width: `${advancePct}%`, animationDelay: "260ms" }}
                />
              )}
              {balancePct > 0 && (
                <div
                  className="h-full animate-progress-expand transition-all duration-700"
                  style={{
                    width: `${advancePct > 0 ? balancePct : 100}%`,
                    backgroundColor: "#c28e36",
                    backgroundImage:
                      "repeating-linear-gradient(45deg, rgba(255,255,255,0.2) 0, rgba(255,255,255,0.2) 6px, transparent 6px, transparent 12px)",
                    animationDelay: "380ms",
                  }}
                />
              )}
            </div>

            {/* Breakdown metrics below progress bar */}
            <div className="grid grid-cols-2 gap-3 pt-0.5">
              <div className="flex items-center justify-between sm:block rounded-xl bg-white/60 sm:bg-transparent px-3 py-2 sm:p-0 border border-[#e5ded4]/60 sm:border-0">
                <div className="flex items-center gap-1.5 text-[11px] text-[#7a6f60] font-normal">
                  <span className="w-2 h-2 bg-[#1e382b] rounded-xs inline-block shrink-0" />
                  <span>Advance collected</span>
                </div>
                <p className="font-bold text-sm sm:text-base text-[#1f2421] sm:pl-3.5 mt-0.5">
                  PKR {advanceCollected.toLocaleString()}
                </p>
              </div>

              <div className="flex items-center justify-between sm:block rounded-xl bg-white/60 sm:bg-transparent px-3 py-2 sm:p-0 border border-[#e5ded4]/60 sm:border-0">
                <div className="flex items-center gap-1.5 text-[11px] text-[#7a6f60] font-normal">
                  <span className="w-2 h-2 bg-[#c28e36] rounded-xs inline-block shrink-0" />
                  <span>Balance due on event day</span>
                </div>
                <p className="font-bold text-sm sm:text-base text-[#1f2421] sm:pl-3.5 mt-0.5">
                  PKR {balanceDue.toLocaleString()}
                </p>
              </div>
            </div>
          </div>

          {/* Card 2: Income by month */}
          <div
            className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-4 sm:p-5 shadow-2xs hover:shadow-sm hover:border-[#d6cec3] transition-all duration-500 animate-overview-in"
            style={{ animationDelay: "240ms" }}
          >
            <div className="flex items-center justify-between">
              <div>
                <h2 className="font-serif text-lg text-[#1f2421] font-normal leading-tight">Income by month</h2>
                <p className="text-[11px] text-[#7a6f60] font-normal">Confirmed bookings, last 6 months</p>
              </div>
            </div>

            {/* Compact Vertical Bar Chart */}
            <div className="mt-3 pt-2">
              <div className="h-28 sm:h-32 flex items-end justify-between gap-2 sm:gap-4 px-2 sm:px-4 border-b border-[#d6cec3]">
                {monthlyData.map((m, idx) => {
                  const rev = Number(m.revenue || 0);
                  const isTop = rev > 0 && rev === maxMonthRev;
                  const heightPct = rev > 0 ? Math.max(14, Math.round((rev / maxMonthRev) * 100)) : 0;

                  return (
                    <div
                      key={idx}
                      className="flex-1 flex flex-col items-center justify-end h-full group cursor-default"
                      title={`${m.month}: PKR ${rev.toLocaleString()}`}
                    >
                      {isTop && (
                        <span className="text-[11px] font-semibold text-[#1f2421] mb-1 whitespace-nowrap">
                          {rev.toLocaleString()}
                        </span>
                      )}
                      {rev > 0 ? (
                        <div
                          className="w-full max-w-[48px] bg-[#1e382b] group-hover:bg-[#2a4d3c] rounded-t-lg animate-bar-rise transition-colors duration-300"
                          style={{
                            height: `${heightPct}%`,
                            animationDelay: `${320 + idx * 95}ms`,
                          }}
                        />
                      ) : (
                        <div
                          className="w-full max-w-[48px] h-1.5 bg-[#d6cec3] group-hover:bg-[#b8ad9e] rounded-full mb-0 transition-colors duration-300 animate-bar-rise"
                          style={{ animationDelay: `${320 + idx * 95}ms` }}
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Month Labels below axis */}
              <div className="flex items-center justify-between gap-2 sm:gap-4 px-2 sm:px-4 pt-2">
                {monthlyData.map((m, idx) => (
                  <div key={idx} className="flex-1 text-center text-[11px] text-[#7a6f60] font-medium">
                    {m.month}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Card 3: Split 2-Column Overview (Venue & Total Bookings) */}
          <div
            className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-4 sm:p-5 grid grid-cols-2 divide-x divide-[#e5ded4] shadow-2xs hover:shadow-sm hover:border-[#d6cec3] transition-all duration-500 animate-overview-in"
            style={{ animationDelay: "350ms" }}
          >
            <div className="pr-4">
              <p className="font-serif text-xl sm:text-2xl text-[#1f2421] font-normal truncate leading-tight">
                {brandSettings.hallName || "Chamkani Hall"}
              </p>
              <p className="text-[11px] text-[#7a6f60] font-normal mt-1">Managed Venue (Hall Profile)</p>
            </div>
            <div className="pl-4 sm:pl-6">
              <p className="font-serif text-xl sm:text-2xl text-[#1f2421] font-normal leading-tight">
                {data.totalBookings || 0}
              </p>
              <p className="text-[11px] text-[#7a6f60] font-normal mt-1">
                Bookings in total · {data.confirmedBookings || 0} confirmed · {data.holdBookings || 0} on hold
              </p>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (4 COLS) */}
        <div className="lg:col-span-4 space-y-4 flex flex-col">
          {/* Card 1: TODAY (Deep Racing Green with Amber button) */}
          <div
            className="rounded-2xl bg-[#1e382b] text-white p-4 sm:p-5 space-y-3 shadow-sm hover:shadow-md transition-all duration-500 animate-overview-in"
            style={{ animationDelay: "190ms" }}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] tracking-widest font-bold uppercase text-[#c28e36]">
                TODAY
              </span>
              <span className="inline-flex items-center gap-1.5 text-[10px] font-medium text-white/75">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                {todayEvent ? "Event Scheduled" : "Open"}
              </span>
            </div>

            {todayEvent ? (
              <div className="space-y-2.5">
                <div>
                  <h3 className="font-serif text-xl sm:text-2xl text-white leading-tight font-normal capitalize">
                    {todayEvent.eventType?.toLowerCase() || "Barat"}, {todayEvent.customerName}
                  </h3>
                  <p className="text-xs text-white/70 font-normal mt-0.5">
                    {todayEvent.hall?.name || brandSettings.hallName || "Chamkani Hall"}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] text-white capitalize">
                    {todayIsNight ? "Night session" : "Day session"}
                  </span>
                  <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] text-white capitalize">
                    {todayEvent.eventType?.toLowerCase() || "Barat"}
                  </span>
                </div>

                <Link
                  href="/dashboard/bookings"
                  className="flex items-center justify-center gap-1.5 w-full text-center rounded-xl bg-[#c28e36] hover:bg-[#b07d2c] text-[#1f2421] font-bold py-2 text-xs sm:text-sm transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.98] shadow-xs"
                >
                  <span>Open booking</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div>
                  <h3 className="font-serif text-xl sm:text-2xl text-white leading-tight font-normal">
                    No events today
                  </h3>
                  <p className="text-xs text-white/70 font-normal mt-0.5">
                    Your hall is currently available today.
                  </p>
                </div>
                <Link
                  href="/dashboard/calendar"
                  className="flex items-center justify-center gap-1.5 w-full text-center rounded-xl bg-[#c28e36] hover:bg-[#b07d2c] text-[#1f2421] font-bold py-2 text-xs sm:text-sm transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.98] shadow-xs"
                >
                  <span>Check availability</span>
                  <ArrowUpRight className="h-3.5 w-3.5" />
                </Link>
              </div>
            )}
          </div>

          {/* Card 2: Upcoming Events */}
          <div
            className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-4 sm:p-5 space-y-3 shadow-2xs hover:shadow-sm hover:border-[#d6cec3] transition-all duration-500 flex-1 flex flex-col animate-overview-in"
            style={{ animationDelay: "300ms" }}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-serif text-lg text-[#1f2421] font-normal leading-tight">Upcoming</h3>
                <p className="text-[11px] text-[#7a6f60] font-normal">Next scheduled events</p>
              </div>
              <Link
                href="/dashboard/bookings"
                className="text-xs font-bold text-[#1f2421] underline hover:text-[#1e382b] transition-colors"
              >
                All bookings
              </Link>
            </div>

            <div className="border-t border-[#e5ded4]" />

            <div className="space-y-2 flex-1 flex flex-col justify-center">
              {upcomingEvents.length > 0 ? (
                upcomingEvents.map((evt, idx) => {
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
                      className="flex items-center gap-3 p-1.5 -mx-1.5 rounded-xl hover:bg-white/80 transition-all duration-300 animate-overview-in"
                      style={{ animationDelay: `${360 + idx * 80}ms` }}
                    >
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
                          {evt.eventType || "Barat"}
                        </p>
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="py-6 text-center space-y-1.5">
                  <div className="mx-auto h-8 w-8 rounded-full bg-[#ebe3d7]/70 flex items-center justify-center text-[#7a6f60]">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <p className="text-xs font-medium text-[#7a6f60]">No upcoming events scheduled yet.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
