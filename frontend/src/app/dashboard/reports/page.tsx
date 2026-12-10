"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { reportApi, HallIncomeReport, PaymentDateSummaryRow } from "@/services/api/report.api";
import { useAuth } from "@/context/auth-context";
import { PermissionGuard } from "@/components/auth/permission-guard";
import { STAFF_PERMISSIONS } from "@/lib/permissions";
import { DateRangeFilter, DateFilterValue } from "@/components/ui/date-range-filter";
import { MonthlyBarChart } from "@/components/ui/monthly-bar-chart";
import { getKarachiToday } from "@/lib/karachiDate";
import {
  Download,
  Printer,
} from "lucide-react";

export default function OwnerReportsPage() {
  const { hasPermission } = useAuth();
  const canViewReports = hasPermission(STAFF_PERMISSIONS.VIEW_REPORTS);
  const [dateFilter, setDateFilter] = useState<DateFilterValue>({});
  const hasDateFilter = Boolean(dateFilter.startDate || dateFilter.endDate);

  // Fetch hall-by-hall breakdown + payment-date monthly & yearly summaries + monthlyChart
  const { data: incomeResponse, isLoading: hallsLoading } = useQuery({
    queryKey: ["owner-hall-income-breakdown", dateFilter.startDate || null, dateFilter.endDate || null],
    queryFn: async () => {
      const res = await reportApi.getHallIncome(
        hasDateFilter
          ? { startDate: dateFilter.startDate, endDate: dateFilter.endDate }
          : undefined
      );
      const list = (res as any)?.reports ?? (res as any)?.halls ?? (Array.isArray(res) ? res : []);
      return {
        halls: (list || []) as HallIncomeReport[],
        monthlySummary: ((res as any)?.monthlySummary || []) as PaymentDateSummaryRow[],
        yearlySummary: ((res as any)?.yearlySummary || []) as PaymentDateSummaryRow[],
        monthlyChart: ((res as any)?.monthlyChart || []) as any[],
      };
    },
    enabled: canViewReports,
  });

  if (!canViewReports) {
    return (
      <PermissionGuard required={STAFF_PERMISSIONS.VIEW_REPORTS} title="Financial Reports Restricted">
        {null}
      </PermissionGuard>
    );
  }

  const hallsData = incomeResponse?.halls || [];
  const monthlySummary = incomeResponse?.monthlySummary || [];
  const yearlySummary = incomeResponse?.yearlySummary || [];

  const totalGrossRevenue = hallsData.reduce((acc, r) => acc + Number(r.grossRevenue ?? r.totalRevenue ?? 0), 0);
  const totalCollected = hallsData.reduce((acc, r) => acc + Number(r.totalCollected ?? 0), 0);
  const totalWaived = hallsData.reduce((acc, r) => acc + Number(r.totalWaived ?? 0), 0);
  const totalRefunded = hallsData.reduce((acc, r) => acc + Number(r.totalRefunded ?? 0), 0);
  const netIncome = hallsData.reduce(
    (acc, r) => acc + Number(r.netIncome ?? Math.max(0, Number(r.totalCollected ?? 0) - Number(r.totalRefunded ?? 0))),
    0
  );
  const remainingPayments = hallsData.reduce((acc, r) => acc + Number(r.pendingBalance ?? 0), 0);

  const handleExportCSV = () => {
    if (!hallsData || hallsData.length === 0) return;
    const headers = [
      "Hall Name",
      "City",
      "Active Bookings",
      "Gross Booking Amount (PKR)",
      "Actual Payments Received (PKR)",
      "Total Waived Amount (PKR)",
      "Total Refunded Amount (PKR)",
      "Net Income (PKR)",
      "Outstanding Balance (PKR)",
    ];
    const rows = hallsData.map((r) => {
      const gross = Number(r.grossRevenue ?? r.totalRevenue ?? 0);
      const waived = Number(r.totalWaived ?? 0);
      const collected = Number(r.totalCollected ?? 0);
      const refunded = Number(r.totalRefunded ?? 0);
      const netInc = Number(r.netIncome ?? Math.max(0, collected - refunded));
      const pending = Number(r.pendingBalance ?? Math.max(0, gross - collected - waived));
      return [
        `"${r.hallName}"`,
        `"${r.city}"`,
        r.totalBookings,
        gross,
        collected,
        waived,
        refunded,
        netInc,
        pending,
      ];
    });
    const csvContent = "data:text/csv;charset=utf-8," + [headers.join(","), ...rows.map((e) => e.join(","))].join("\n");
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement("a");
    link.setAttribute("href", encodedUri);
    link.setAttribute("download", `Hall_Owner_Revenue_Statement_${getKarachiToday()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  const monthlyData =
    incomeResponse?.monthlyChart && incomeResponse.monthlyChart.length > 0
      ? incomeResponse.monthlyChart
      : [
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
      {/* 2. UNIFIED 6-METRIC FINANCIAL SUMMARY CARD                     */}
      {/* ============================================================== */}
      <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-5 sm:p-6 lg:px-2 lg:py-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 divide-y sm:divide-y-0 lg:divide-x divide-[#e5ded4] gap-4 lg:gap-0 shadow-2xs">
        <div className="min-w-0 lg:px-3 lg:pt-0">
          <span className="text-[10px] font-bold uppercase tracking-wider lg:tracking-normal lg:block lg:leading-tight lg:min-h-[2.5em] 2xl:min-h-0 text-[#7a6f60]">
            GROSS BOOKING AMOUNT
          </span>
          <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-xl sm:text-2xl lg:text-base xl:text-lg 2xl:text-2xl text-[#1f2421] mt-1.5 lg:mt-1">
            PKR {totalGrossRevenue.toLocaleString()}
          </p>
          <p className="text-[11px] text-[#7a6f60] font-normal mt-1">
            Total active agreed rent
          </p>
        </div>

        <div className="min-w-0 lg:px-3 pt-3 sm:pt-0 lg:pt-0">
          <span className="text-[10px] font-bold uppercase tracking-wider lg:tracking-normal lg:block lg:leading-tight lg:min-h-[2.5em] 2xl:min-h-0 text-emerald-800">
            ACTUAL PAYMENTS RECEIVED
          </span>
          <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-xl sm:text-2xl lg:text-base xl:text-lg 2xl:text-2xl text-emerald-800 mt-1.5 lg:mt-1">
            PKR {totalCollected.toLocaleString()}
          </p>
          <p className="text-[11px] text-[#7a6f60] font-normal mt-1">
            Completed receipts only
          </p>
        </div>

        <div className="min-w-0 lg:px-3 pt-3 lg:pt-0 lg:pt-0">
          <span className="text-[10px] font-bold uppercase tracking-wider lg:tracking-normal lg:block lg:leading-tight lg:min-h-[2.5em] 2xl:min-h-0 text-amber-800">
            TOTAL WAIVED AMOUNT
          </span>
          <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-xl sm:text-2xl lg:text-base xl:text-lg 2xl:text-2xl text-amber-800 mt-1.5 lg:mt-1">
            PKR {totalWaived.toLocaleString()}
          </p>
          <p className="text-[11px] text-[#7a6f60] font-normal mt-1">
            Excluded from income
          </p>
        </div>

        <div className="min-w-0 lg:px-3 pt-3 lg:pt-0 lg:pt-0">
          <span className="text-[10px] font-bold uppercase tracking-wider lg:tracking-normal lg:block lg:leading-tight lg:min-h-[2.5em] 2xl:min-h-0 text-sky-800">
            TOTAL REFUNDED AMOUNT
          </span>
          <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-xl sm:text-2xl lg:text-base xl:text-lg 2xl:text-2xl text-sky-800 mt-1.5 lg:mt-1">
            PKR {totalRefunded.toLocaleString()}
          </p>
          <p className="text-[11px] text-[#7a6f60] font-normal mt-1">
            Completed refunds deducted
          </p>
        </div>

        <div className="min-w-0 lg:px-3 pt-3 lg:pt-0 lg:pt-0">
          <span className="text-[10px] font-bold uppercase tracking-wider lg:tracking-normal lg:block lg:leading-tight lg:min-h-[2.5em] 2xl:min-h-0 text-[#1e382b]">
            NET INCOME
          </span>
          <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-xl sm:text-2xl lg:text-base xl:text-lg 2xl:text-2xl text-[#1e382b] mt-1.5 lg:mt-1">
            PKR {netIncome.toLocaleString()}
          </p>
          <p className="text-[11px] text-[#7a6f60] font-normal mt-1">
            Received minus refunds
          </p>
        </div>

        <div className="min-w-0 lg:px-3 pt-3 lg:pt-0 lg:pt-0">
          <span className="text-[10px] font-bold uppercase tracking-wider lg:tracking-normal lg:block lg:leading-tight lg:min-h-[2.5em] 2xl:min-h-0 text-[#c28e36]">
            OUTSTANDING BALANCE
          </span>
          <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-xl sm:text-2xl lg:text-base xl:text-lg 2xl:text-2xl text-[#c28e36] mt-1.5 lg:mt-1">
            PKR {remainingPayments.toLocaleString()}
          </p>
          <p className="text-[11px] text-[#7a6f60] font-normal mt-1">
            Remaining customer dues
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

        <MonthlyBarChart data={monthlyData} heightClass="h-44 sm:h-52" />
      </div>

      {/* ============================================================== */}
      {/* 3b. MONTHLY & YEARLY PAYMENT-DATE INCOME TABLES                */}
      {/* ============================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] overflow-hidden shadow-2xs">
          <div className="border-b border-[#e5ded4] p-4">
            <h3 className="font-serif text-base text-[#1f2421] font-normal">Monthly Payment Date Report</h3>
            <p className="text-[11px] text-[#7a6f60]">
              Actual payments received minus completed refunds (grouped by Payment Date in Asia/Karachi)
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#faf7f2] text-[10px] font-bold uppercase tracking-wider text-[#7a6f60] border-b border-[#e5ded4]">
                <tr>
                  <th className="px-4 py-2.5">Month</th>
                  <th className="px-4 py-2.5 text-right">Received</th>
                  <th className="px-4 py-2.5 text-right">Refunded</th>
                  <th className="px-4 py-2.5 text-right">Net Income</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5ded4]">
                {monthlySummary.length > 0 ? (
                  monthlySummary.map((row) => (
                    <tr key={row.period}>
                      <td className="px-4 py-2.5 font-mono font-bold text-[#1f2421]">{row.period}</td>
                      <td className="px-4 py-2.5 text-right font-semibold text-emerald-800">
                        PKR {Number(row.received).toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-sky-800">
                        PKR {Number(row.refunded).toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold text-[#1e382b]">
                        PKR {Number(row.netIncome).toLocaleString()}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-[#7a6f60]">
                      No payment transactions recorded yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] overflow-hidden shadow-2xs">
          <div className="border-b border-[#e5ded4] p-4">
            <h3 className="font-serif text-base text-[#1f2421] font-normal">Yearly Payment Date Report</h3>
            <p className="text-[11px] text-[#7a6f60]">
              Annual cash collected, completed refunds deducted, and Net Income
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#faf7f2] text-[10px] font-bold uppercase tracking-wider text-[#7a6f60] border-b border-[#e5ded4]">
                <tr>
                  <th className="px-4 py-2.5">Year</th>
                  <th className="px-4 py-2.5 text-right">Received</th>
                  <th className="px-4 py-2.5 text-right">Refunded</th>
                  <th className="px-4 py-2.5 text-right">Net Income</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#e5ded4]">
                {yearlySummary.length > 0 ? (
                  yearlySummary.map((row) => (
                    <tr key={row.period}>
                      <td className="px-4 py-2.5 font-mono font-bold text-[#1f2421]">{row.period}</td>
                      <td className="px-4 py-2.5 text-right font-semibold text-emerald-800">
                        PKR {Number(row.received).toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 text-right font-semibold text-sky-800">
                        PKR {Number(row.refunded).toLocaleString()}
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold text-[#1e382b]">
                        PKR {Number(row.netIncome).toLocaleString()}
                      </td>
                    </tr>
                  ))
                ) : (
                  <tr>
                    <td colSpan={4} className="px-4 py-6 text-center text-[#7a6f60]">
                      No yearly records yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 4. HALL-BY-HALL BREAKDOWN TABLE                                */}
      {/* ============================================================== */}
      <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] overflow-hidden shadow-2xs">
        <div className="border-b border-[#e5ded4] p-5">
          <h3 className="font-serif text-lg text-[#1f2421] font-normal">Venue Revenue Breakdown</h3>
          <p className="text-xs text-[#7a6f60] font-normal mt-0.5">Gross bookings, actual collections, waivers, refunds, net income, and pending dues</p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs text-[#1f2421]">
            <thead className="bg-[#faf7f2] text-[11px] font-bold uppercase tracking-wider text-[#7a6f60] border-b border-[#e5ded4] select-none">
              <tr>
                <th className="px-4 py-3.5">Hall Name</th>
                <th className="px-4 py-3.5">City</th>
                <th className="px-4 py-3.5 text-center">Active Bookings</th>
                <th className="px-4 py-3.5 text-right">Gross Booking (PKR)</th>
                <th className="px-4 py-3.5 text-right">Payments Received</th>
                <th className="px-4 py-3.5 text-right">Waived Amount</th>
                <th className="px-4 py-3.5 text-right">Refunded</th>
                <th className="px-4 py-3.5 text-right">Net Income</th>
                <th className="px-4 py-3.5 text-right">Outstanding Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5ded4]">
              {hallsLoading ? (
                <tr>
                  <td colSpan={9} className="px-5 py-12 text-center text-xs text-[#7a6f60]">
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
                  const refunded = Number(r.totalRefunded ?? 0);
                  const netInc = Number(r.netIncome ?? Math.max(0, collected - refunded));
                  const pending = Number(r.pendingBalance ?? Math.max(0, gross - collected - waived));

                  return (
                    <tr key={r.hallId} className="hover:bg-[#ebe3d7]/20 transition">
                      <td className="px-4 py-4 font-bold text-xs text-[#1f2421]">{r.hallName}</td>
                      <td className="px-4 py-4 text-xs text-[#7a6f60] font-medium">{r.city}</td>
                      <td className="px-4 py-4 text-center">
                        <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold border border-[#d6cec3] bg-white text-[#1f2421]">
                          {r.totalBookings}
                        </span>
                      </td>
                      <td className="px-4 py-4 text-right font-bold text-xs text-[#1f2421]">
                        PKR {gross.toLocaleString()}
                      </td>
                      <td className="px-4 py-4 text-right font-semibold text-xs text-emerald-800">
                        PKR {collected.toLocaleString()}
                      </td>
                      <td className="px-4 py-4 text-right font-semibold text-xs text-amber-800">
                        PKR {waived.toLocaleString()}
                      </td>
                      <td className="px-4 py-4 text-right font-semibold text-xs text-sky-800">
                        PKR {refunded.toLocaleString()}
                      </td>
                      <td className="px-4 py-4 text-right font-bold text-xs text-[#1e382b]">
                        PKR {netInc.toLocaleString()}
                      </td>
                      <td className="px-4 py-4 text-right font-semibold text-xs text-[#c28e36]">
                        PKR {pending.toLocaleString()}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={9} className="px-5 py-10 text-center text-xs text-[#7a6f60] font-medium">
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
