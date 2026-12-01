"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { reportApi, HallIncomeReport, OwnerOverview } from "@/services/api/report.api";
import { DateRangeFilter, DateFilterValue } from "@/components/ui/date-range-filter";
import { MonthlyLineChart } from "@/components/ui/monthly-line-chart";
import {
  Download,
  Printer,
} from "lucide-react";

export default function OwnerReportsPage() {
  const [dateFilter, setDateFilter] = useState<DateFilterValue>({});
  const hasDateFilter = Boolean(dateFilter.startDate || dateFilter.endDate);

  // Fetch overview metrics
  const { data: overviewData, isLoading: overviewLoading } = useQuery<OwnerOverview>({
    queryKey: ["owner-overview-reports", dateFilter.startDate || null, dateFilter.endDate || null],
    queryFn: async () => {
      const res = await reportApi.getOverview(
        hasDateFilter
          ? { startDate: dateFilter.startDate, endDate: dateFilter.endDate }
          : undefined
      );
      return res as OwnerOverview;
    },
  });

  // Fetch hall-by-hall breakdown
  const { data: hallsData, isLoading: hallsLoading } = useQuery({
    queryKey: ["owner-hall-income-breakdown", dateFilter.startDate || null, dateFilter.endDate || null],
    queryFn: async () => {
      const res = await reportApi.getHallIncome(
        hasDateFilter
          ? { startDate: dateFilter.startDate, endDate: dateFilter.endDate }
          : undefined
      );
      const list = (res as any)?.reports ?? (res as any)?.halls ?? (Array.isArray(res) ? res : []);
      return (list || []) as HallIncomeReport[];
    },
  });

  const handleExportCSV = () => {
    if (!hallsData || hallsData.length === 0) return;
    const headers = [
      "Hall Name",
      "City",
      "Total Bookings",
      "Gross Booking Amount (PKR)",
      "Cash Collected (PKR)",
      "Waived / Discounts (PKR)",
      "Pending Balance (PKR)",
      "Net Agreed Revenue (PKR)",
    ];
    const rows = hallsData.map((r) => {
      const gross = Number(r.grossRevenue ?? r.totalRevenue ?? 0);
      const waived = Number(r.totalWaived ?? 0);
      const collected = Number(r.totalCollected ?? 0);
      const pending = Number(r.pendingBalance ?? Math.max(0, gross - collected - waived));
      const netAgreed = Number(r.totalRevenue ?? Math.max(0, gross - waived));
      return [
        `"${r.hallName}"`,
        `"${r.city}"`,
        r.totalBookings,
        gross,
        collected,
        waived,
        pending,
        netAgreed,
      ];
    });
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Hall_Owner_Revenue_Statement_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const monthlyData = overviewData?.monthlyChart && overviewData.monthlyChart.length > 0 ? overviewData.monthlyChart : [
    { month: "Jul", revenue: 0, bookings: 0 },
    { month: "Aug", revenue: 0, bookings: 0 },
    { month: "Sep", revenue: 0, bookings: 0 },
    { month: "Oct", revenue: 0, bookings: 0 },
    { month: "Nov", revenue: 0, bookings: 0 },
    { month: "Dec", revenue: 0, bookings: 0 },
  ];

  return (
    <div className="printable-area space-y-6 select-none font-sans">
      {/* ============================================================== */}
      {/* 1. TOP HEADER (Editorial luxury styling)                       */}
      {/* ============================================================== */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl text-[#1f2421] font-normal tracking-tight">
            Income & Financial Reports
          </h1>
          <p className="text-xs text-[#7a6f60] font-normal mt-0.5">
            Hall revenue breakdown, collection ledger, and pending balances for your venue
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
          <DateRangeFilter
            value={dateFilter}
            onChange={setDateFilter}
            placeholder="Calendar"
            align="right"
          />
          <button
            onClick={() => window.print()}
            className="rounded-lg border border-[#d6cec3] bg-white px-4 py-2 text-xs sm:text-sm font-semibold text-[#1f2421] hover:bg-[#faf7f2] transition shadow-xs flex items-center gap-1.5 cursor-pointer"
          >
            <Printer className="h-4 w-4 text-[#7a6f60]" />
            <span>Print Report</span>
          </button>
          <button
            onClick={handleExportCSV}
            className="rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-4 py-2 text-xs sm:text-sm font-semibold text-white transition shadow-xs flex items-center gap-1.5 active:scale-[0.98] cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 2. UNIFIED 5-METRIC FINANCIAL SUMMARY CARD                     */}
      {/* ============================================================== */}
      <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 divide-y sm:divide-y-0 lg:divide-x divide-[#e5ded4] gap-4 lg:gap-0 shadow-2xs">
        <div className="lg:pr-4">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#7a6f60]">
            GROSS BOOKING AMOUNT
          </span>
          <p className="font-serif text-xl sm:text-2xl text-[#1f2421] font-normal mt-1.5 tabular-nums">
            PKR {Number(overviewData?.totalGrossRevenue ?? overviewData?.totalRevenue ?? 0).toLocaleString()}
          </p>
          <p className="text-[11px] text-[#7a6f60] font-normal mt-1">
            Total agreed before waivers
          </p>
        </div>

        <div className="lg:px-4 pt-3 sm:pt-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-800">
            CASH COLLECTED
          </span>
          <p className="font-serif text-xl sm:text-2xl text-emerald-800 font-normal mt-1.5 tabular-nums">
            PKR {Number(overviewData?.advanceReceived || 0).toLocaleString()}
          </p>
          <p className="text-[11px] text-[#7a6f60] font-normal mt-1">
            Actual payments received
          </p>
        </div>

        <div className="lg:px-4 pt-3 lg:pt-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-800">
            WAIVED / DISCOUNTS
          </span>
          <p className="font-serif text-xl sm:text-2xl text-amber-800 font-normal mt-1.5 tabular-nums">
            PKR {Number(overviewData?.totalWaived || 0).toLocaleString()}
          </p>
          <p className="text-[11px] text-[#7a6f60] font-normal mt-1">
            Excluded from received cash
          </p>
        </div>

        <div className="lg:px-4 pt-3 lg:pt-0">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#c28e36]">
            PENDING BALANCE
          </span>
          <p className="font-serif text-xl sm:text-2xl text-[#c28e36] font-normal mt-1.5 tabular-nums">
            PKR {Number(overviewData?.remainingPayments || 0).toLocaleString()}
          </p>
          <p className="text-[11px] text-[#7a6f60] font-normal mt-1">
            Remaining customer dues
          </p>
        </div>

        <div className="lg:pl-4 pt-3 lg:pt-0 sm:col-span-2 lg:col-span-1">
          <span className="text-[10px] font-bold uppercase tracking-wider text-[#1e382b]">
            NET AGREED REVENUE
          </span>
          <p className="font-serif text-xl sm:text-2xl text-[#1e382b] font-normal mt-1.5 tabular-nums">
            PKR {Number(overviewData?.totalRevenue || 0).toLocaleString()}
          </p>
          <p className="text-[11px] text-[#7a6f60] font-normal mt-1">
            Gross minus waived discounts
          </p>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 3. MONTHLY CHART CARD (Actual Received Payments Only)          */}
      {/* ============================================================== */}
      <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-5 sm:p-6 shadow-2xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="font-serif text-lg sm:text-xl text-[#1f2421] font-normal">Income by month</h2>
            <p className="text-xs text-[#7a6f60] font-normal mt-0.5">
              Actual received payments per month {hasDateFilter ? "(centered on selected date)" : "(excludes waived & unpaid balances)"}
            </p>
          </div>
          <span className="text-xs font-semibold px-3 py-1 rounded-full border border-[#d6cec3] bg-white text-[#1e382b]">
            Actual Cash Received
          </span>
        </div>

        <MonthlyLineChart data={monthlyData} heightClass="h-44 sm:h-52" />
      </div>

      {/* ============================================================== */}
      {/* 4. HALL-BY-HALL BREAKDOWN TABLE                                */}
      {/* ============================================================== */}
      <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] overflow-hidden shadow-2xs">
        <div className="border-b border-[#e5ded4] p-5">
          <h3 className="font-serif text-lg text-[#1f2421] font-normal">Venue Revenue Breakdown</h3>
          <p className="text-xs text-[#7a6f60] font-normal mt-0.5">Gross bookings, actual collections, waivers, pending dues, and net agreed revenue</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-[#1f2421]">
            <thead className="bg-[#faf7f2] text-[11px] font-bold uppercase tracking-wider text-[#7a6f60] border-b border-[#e5ded4] select-none">
              <tr>
                <th className="px-5 py-3.5">Hall Name</th>
                <th className="px-5 py-3.5">City</th>
                <th className="px-5 py-3.5 text-center">Active Bookings</th>
                <th className="px-5 py-3.5 text-right">Gross Booking (PKR)</th>
                <th className="px-5 py-3.5 text-right">Cash Collected</th>
                <th className="px-5 py-3.5 text-right">Waived / Discounts</th>
                <th className="px-5 py-3.5 text-right">Pending Balance</th>
                <th className="px-5 py-3.5 text-right">Net Agreed Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5ded4]">
              {hallsLoading ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-xs text-[#7a6f60]">
                    <div className="flex justify-center">
                      <div className="h-7 w-7 animate-spin rounded-full border-3 border-[#1e382b] border-t-transparent" />
                    </div>
                  </td>
                </tr>
              ) : hallsData && hallsData.length > 0 ? (
                hallsData.map((r) => {
                  const gross = Number(r.grossRevenue ?? r.totalRevenue ?? 0);
                  const waived = Number(r.totalWaived ?? 0);
                  const collected = Number(r.totalCollected ?? 0);
                  const pending = Number(r.pendingBalance ?? Math.max(0, gross - collected - waived));
                  const netAgreed = Number(r.totalRevenue ?? Math.max(0, gross - waived));

                  return (
                    <tr key={r.hallId} className="hover:bg-[#ebe3d7]/20 transition">
                      <td className="px-5 py-4 font-bold text-xs text-[#1f2421]">{r.hallName}</td>
                      <td className="px-5 py-4 text-xs text-[#7a6f60] font-medium">{r.city}</td>
                      <td className="px-5 py-4 text-center">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border border-[#d6cec3] bg-white text-[#1f2421]">
                          {r.totalBookings}
                        </span>
                      </td>
                      <td className="px-5 py-4 text-right font-bold text-xs text-[#1f2421]">
                        PKR {gross.toLocaleString()}
                      </td>
                      <td className="px-5 py-4 text-right font-semibold text-xs text-emerald-800">
                        PKR {collected.toLocaleString()}
                      </td>
                      <td className="px-5 py-4 text-right font-semibold text-xs text-amber-800">
                        PKR {waived.toLocaleString()}
                      </td>
                      <td className="px-5 py-4 text-right font-semibold text-xs text-[#c28e36]">
                        PKR {pending.toLocaleString()}
                      </td>
                      <td className="px-5 py-4 text-right font-bold text-xs text-[#1e382b]">
                        PKR {netAgreed.toLocaleString()}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-xs text-[#7a6f60] font-medium">
                    No financial records available yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
