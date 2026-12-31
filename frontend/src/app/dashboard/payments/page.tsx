"use client";

import { NumberInput } from "@/components/ui/numeric-inputs";
import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { paymentApi, Payment, WaiverRecord, RefundRecord } from "@/services/api/payment.api";
import { bookingApi } from "@/services/api/booking.api";
import { notifyTrialExpired } from "@/lib/trial";
import { Modal } from "@/components/ui/modal";
import { DateRangeFilter, DateFilterValue } from "@/components/ui/date-range-filter";
import { getKarachiToday, todayRange, isSingleDay, useKarachiMidnightReset } from "@/lib/karachiDate";
import { useAuth } from "@/context/auth-context";
import { PermissionGuard } from "@/components/auth/permission-guard";
import { STAFF_PERMISSIONS } from "@/lib/permissions";
import {
  Plus,
  Printer,
  AlertCircle,
  X,
  BadgePercent,
  RotateCcw,
} from "lucide-react";

function formatPaymentMethodLabel(p: Payment): string {
  const ref = p.transactionReference || p.reference || "";
  const raw = p.method || p.paymentMethod || "CASH";
  if (ref.startsWith("JazzCash")) return "JazzCash";
  if (ref.startsWith("EasyPaisa")) return "EasyPaisa";
  if (raw === "BANK_TRANSFER") return "Bank Transfer";
  if (raw === "ONLINE" || raw === "CARD") return "Online";
  if (raw === "CHEQUE") return "Cheque";
  if (raw === "CASH") return "Cash";
  return raw;
}

export default function OwnerPaymentsPage() {
  const { brandSettings, hasPermission, isReadOnly } = useAuth();
  const canAccessPaymentsPage = hasPermission([
    STAFF_PERMISSIONS.MANAGE_PAYMENTS,
    STAFF_PERMISSIONS.VIEW_PAYMENT_HISTORY,
  ]);
  const canManagePayments = hasPermission(STAFF_PERMISSIONS.MANAGE_PAYMENTS);
  const canViewReceipts = hasPermission(STAFF_PERMISSIONS.VIEW_PAYMENT_HISTORY);
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  // Opens on today's payments; older ones are reached through the calendar
  const [dateFilter, setDateFilter] = useState<DateFilterValue>(todayRange);

  useKarachiMidnightReset((newToday, prevToday) => {
    setDateFilter((current) =>
      isSingleDay(current, prevToday) ? { startDate: newToday, endDate: newToday } : current
    );
  });
  const emptyText = isSingleDay(dateFilter, getKarachiToday())
    ? "No payments added today. Pick a date in the calendar to see older records."
    : "No payment records recorded yet.";
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [selectedPayment, setSelectedPayment] = useState<Payment | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const [paymentForm, setPaymentForm] = useState<{
    bookingId: string;
    amount: number | "";
    paymentMethod: "CASH" | "BANK_TRANSFER" | "ONLINE" | "CHEQUE";
    reference: string;
    notes: string;
  }>({
    bookingId: "",
    amount: 10000,
    paymentMethod: "CASH",
    reference: "",
    notes: "",
  });

  // Fetch payments + separate waiver records
  const { data, isLoading } = useQuery({
    queryKey: ["owner-payments", dateFilter.startDate || null, dateFilter.endDate || null, page],
    queryFn: async () => {
      const res = await paymentApi.getAll({
        startDate: dateFilter.startDate || undefined,
        endDate: dateFilter.endDate || undefined,
        page,
        limit: 15,
      });
      return res as {
        payments: Payment[];
        waivers?: WaiverRecord[];
        refunds?: RefundRecord[];
        totals?: {
          totalCashReceived: number;
          totalWaivedAmount: number;
          totalRefundedCompleted?: number;
          totalRefundedPending?: number;
          netIncome?: number;
          paymentsCount: number;
          waiversCount: number;
          refundsCount?: number;
        };
        pagination: { total: number; page: number; totalPages: number };
      };
    },
    enabled: canAccessPaymentsPage,
  });

  // Fetch active bookings for Record Payment dropdown
  const { data: bookingsData } = useQuery({
    queryKey: ["owner-active-bookings-for-payments"],
    queryFn: async () => {
      const res = await bookingApi.getAll({ limit: 100 });
      const all = (res as any)?.bookings || [];
      return all.filter((b: any) => b.status === "CONFIRMED" || b.status === "HOLD");
    },
    enabled: canManagePayments,
  });

  const selectedBookingDetails = bookingsData?.find((b: any) => b.id === paymentForm.bookingId);

  // Add payment mutation
  const addPaymentMutation = useMutation({
    mutationFn: (formData: any) => paymentApi.addPayment(formData),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["owner-payments"] });
      queryClient.invalidateQueries({ queryKey: ["owner-overview"] });
      queryClient.invalidateQueries({ queryKey: ["owner-bookings"] });
      queryClient.invalidateQueries({ queryKey: ["owner-customers"] });
      queryClient.invalidateQueries({ queryKey: ["customer-ledger"] });
      queryClient.invalidateQueries({ queryKey: ["owner-active-bookings-for-payments"] });
      queryClient.invalidateQueries({ queryKey: ["owner-hall-income-breakdown"] });
      setCreateModalOpen(false);
      setFormError(null);
    },
    onError: (err: any) => {
      setFormError(err.message || "Failed to record payment.");
    },
  });

  const completeRefundMutation = useMutation({
    mutationFn: (refundId: string) => paymentApi.completeRefund(refundId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["owner-payments"] });
      queryClient.invalidateQueries({ queryKey: ["owner-overview"] });
      queryClient.invalidateQueries({ queryKey: ["owner-bookings"] });
      queryClient.invalidateQueries({ queryKey: ["owner-customers"] });
      queryClient.invalidateQueries({ queryKey: ["customer-ledger"] });
      queryClient.invalidateQueries({ queryKey: ["owner-hall-income-breakdown"] });
    },
  });

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!paymentForm.bookingId) {
      setFormError("Please select a booking.");
      return;
    }
    const payAmt = Number(paymentForm.amount) || 0;
    if (payAmt <= 0) {
      setFormError("Please enter a valid payment amount.");
      return;
    }
    if (selectedBookingDetails && payAmt > Number(selectedBookingDetails.remainingAmount)) {
      setFormError(
        `Overpayment error: Amount cannot exceed remaining balance of PKR ${Number(
          selectedBookingDetails.remainingAmount
        ).toLocaleString()}`
      );
      return;
    }

    setFormError(null);
    addPaymentMutation.mutate({
      ...paymentForm,
      amount: payAmt,
    });
  };

  const handlePrint = () => {
    window.print();
  };

  // Aggregated metrics from actual payment transactions, refunds & separate waivers
  const totalCount = data?.pagination?.total || data?.payments?.length || 0;
  const totalCashCollected =
    data?.totals?.totalCashReceived ??
    (data?.payments?.reduce((acc, p) => acc + (Number(p.amount) || 0), 0) || 0);
  const waiversList = data?.waivers || [];
  const refundsList = data?.refunds || [];
  const totalWaivedShown =
    data?.totals?.totalWaivedAmount ??
    waiversList.reduce((acc, w) => acc + (Number(w.amount) || 0), 0);
  const totalRefundedCompleted =
    data?.totals?.totalRefundedCompleted ??
    refundsList.filter((r) => r.status === "COMPLETED").reduce((acc, r) => acc + Number(r.amount || 0), 0);
  const netCashIncome =
    data?.totals?.netIncome ?? Math.max(0, totalCashCollected - totalRefundedCompleted);

  if (!canAccessPaymentsPage) {
    return (
      <PermissionGuard
        required={[STAFF_PERMISSIONS.MANAGE_PAYMENTS, STAFF_PERMISSIONS.VIEW_PAYMENT_HISTORY]}
        title="Payments Access Restricted"
      >
        {null}
      </PermissionGuard>
    );
  }

  return (
    <div className="space-y-5 select-none font-sans">
      {/* ============================================================== */}
      {/* 1. TOP HEADER (No global Waive button — waives live per-booking) */}
      {/* ============================================================== */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl text-[#1f2421] font-normal tracking-tight">
            Payments & Receipts
          </h1>
          <p className="text-xs text-[#7a6f60] font-normal mt-0.5">
            Individual payment receipts and separate waiver records (waivers never generate payment receipts)
          </p>
        </div>

        {canManagePayments && (
          <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
            <button
              onClick={() => {
                if (isReadOnly) return notifyTrialExpired();
                setFormError(null);
                setCreateModalOpen(true);
              }}
              title={isReadOnly ? "Disabled: your free trial has expired" : undefined}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-4 py-2 text-xs sm:text-sm font-semibold text-white transition shadow-xs active:scale-[0.98] cursor-pointer ${isReadOnly ? "opacity-50" : ""}`}
            >
              <Plus className="h-4 w-4" />
              <span>Record Payment</span>
            </button>
          </div>
        )}
      </div>

      {/* ============================================================== */}
      {/* 2. UNIFIED 4-COLUMN METRICS CARD                              */}
      {/* ============================================================== */}
      <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-6 lg:px-2 lg:py-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 lg:divide-x divide-[#e5ded4] gap-4 lg:gap-0 shadow-2xs">
        <div className="min-w-0 lg:px-3 lg:pt-0">
          <span className="text-[10px] font-bold uppercase tracking-wider lg:tracking-normal lg:block lg:leading-tight lg:min-h-[2.5em] 2xl:min-h-0 text-[#7a6f60]">
            ACTUAL PAYMENT RECEIPTS
          </span>
          <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-xl sm:text-2xl lg:text-base xl:text-lg 2xl:text-2xl text-[#1f2421] mt-1.5 lg:mt-1">
            {totalCount}
          </p>
          <p className="text-xs text-[#7a6f60] font-normal mt-1">Verified payment transactions only</p>
        </div>

        <div className="min-w-0 lg:px-3 pt-4 lg:pt-0 lg:pt-0">
          <span className="text-[10px] font-bold uppercase tracking-wider lg:tracking-normal lg:block lg:leading-tight lg:min-h-[2.5em] 2xl:min-h-0 text-emerald-800">
            CASH & BANK COLLECTED
          </span>
          <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-xl sm:text-2xl lg:text-base xl:text-lg 2xl:text-2xl text-emerald-800 mt-1.5 lg:mt-1">
            PKR {totalCashCollected.toLocaleString()}
          </p>
          <p className="text-xs text-[#7a6f60] font-normal mt-1">
            Net after refunds: PKR {netCashIncome.toLocaleString()}
          </p>
        </div>

        <div className="min-w-0 lg:px-3 pt-4 lg:pt-0 lg:pt-0">
          <span className="text-[10px] font-bold uppercase tracking-wider lg:tracking-normal lg:block lg:leading-tight lg:min-h-[2.5em] 2xl:min-h-0 text-sky-800">
            SEPARATE REFUND RECORDS
          </span>
          <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-xl sm:text-2xl lg:text-base xl:text-lg 2xl:text-2xl text-sky-800 mt-1.5 lg:mt-1">
            PKR {totalRefundedCompleted.toLocaleString()}
          </p>
          <p className="text-xs text-[#7a6f60] font-normal mt-1">
            {refundsList.length} refund {refundsList.length === 1 ? "record" : "records"} (deducted from net)
          </p>
        </div>

        <div className="min-w-0 lg:px-3 pt-4 lg:pt-0 lg:pt-0">
          <span className="text-[10px] font-bold uppercase tracking-wider lg:tracking-normal lg:block lg:leading-tight lg:min-h-[2.5em] 2xl:min-h-0 text-amber-800">
            SEPARATE WAIVER RECORDS
          </span>
          <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-xl sm:text-2xl lg:text-base xl:text-lg 2xl:text-2xl text-amber-800 mt-1.5 lg:mt-1">
            PKR {totalWaivedShown.toLocaleString()}
          </p>
          <p className="text-xs text-[#7a6f60] font-normal mt-1">
            {waiversList.length} waiver {waiversList.length === 1 ? "entry" : "entries"} (non-cash)
          </p>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 3. COUNTER & PAYMENT DATE FILTER ROW                           */}
      {/* ============================================================== */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 text-xs text-[#7a6f60] pt-1 font-normal">
        <div className="flex flex-wrap items-center gap-2.5">
          <span>Official Payment Receipts Ledger (Filtered by Payment Date)</span>
          <DateRangeFilter
            value={dateFilter}
            onChange={(next) => {
              setDateFilter(next);
              setPage(1);
            }}
            placeholder="Payment Date"
            align="left"
          />
        </div>
        <span>Showing {data?.payments?.length || 0} of {totalCount} transactions</span>
      </div>

      {/* ============================================================== */}
      {/* 4. PAYMENTS TABLE CARD                                         */}
      {/* ============================================================== */}
      <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] overflow-hidden shadow-2xs">
        {/* Mobile View (< md) */}
        <div className="md:hidden divide-y divide-[#e5ded4]">
          {isLoading ? (
            <div className="py-12 flex justify-center">
              <div className="h-7 w-7 animate-spin rounded-full border-3 border-[#1e382b] border-t-transparent" />
            </div>
          ) : data?.payments && data.payments.length > 0 ? (
            data.payments.map((p) => {
              const receiptNo = p.receiptNumber || `REC-${p.id.slice(0, 8).toUpperCase()}`;
              const methodStr = formatPaymentMethodLabel(p);
              const refStr = p.transactionReference || p.reference || "—";
              const dateVal = p.paymentDate || p.createdAt;

              return (
                <div key={p.id} className="p-4 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono font-bold text-xs text-[#1e382b]">{receiptNo}</span>
                    <span className="rounded-md bg-white border border-[#d6cec3] px-2 py-0.5 text-[10px] font-semibold text-[#1f2421]">
                      {methodStr}
                    </span>
                  </div>

                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-semibold text-xs text-[#1f2421]">{p.booking?.customerName || "Customer"}</h4>
                      <p className="text-[11px] text-[#7a6f60] font-medium">{p.booking?.hall?.name || brandSettings.hallName || "My Hall"}</p>
                      <p className="font-mono text-[11px] text-[#7a6f60] mt-0.5">
                        Booking: {p.booking?.bookingNumber || "—"} · Ref: {refStr}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="font-bold text-xs text-emerald-800">PKR {Number(p.amount).toLocaleString()}</p>
                      <p className="text-[11px] font-mono text-[#7a6f60] mt-0.5">
                        {new Date(dateVal).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                      </p>
                    </div>
                  </div>

                  {canViewReceipts && (
                    <div className="pt-1 flex justify-end">
                      <button
                        onClick={() => setSelectedPayment(p)}
                        className="w-full inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg border border-[#d6cec3] bg-white hover:bg-[#ebe3d7] text-xs font-semibold text-[#1f2421] transition cursor-pointer"
                      >
                        <Printer className="h-3.5 w-3.5" />
                        <span>Receipt Voucher</span>
                      </button>
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <div className="py-10 text-center text-xs text-[#7a6f60] font-medium">
              {emptyText}
            </div>
          )}
        </div>

        {/* Desktop Payments Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs text-[#1f2421]">
            <thead className="bg-[#faf7f2] text-[11px] font-bold uppercase tracking-wider text-[#7a6f60] border-b border-[#e5ded4] select-none">
              <tr>
                <th className="px-4 py-3.5">Receipt #</th>
                <th className="px-4 py-3.5">Booking #</th>
                <th className="px-4 py-3.5">Customer & Venue</th>
                <th className="px-4 py-3.5">Method</th>
                <th className="px-4 py-3.5">Reference</th>
                <th className="px-4 py-3.5">Date</th>
                <th className="px-4 py-3.5 text-right">Amount Paid</th>
                <th className="px-4 py-3.5 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5ded4]">
              {isLoading ? (
                <tr>
                  <td colSpan={8} className="px-5 py-12 text-center text-xs text-[#7a6f60]">
                    <div className="flex justify-center">
                      <div className="h-7 w-7 animate-spin rounded-full border-3 border-[#1e382b] border-t-transparent" />
                    </div>
                  </td>
                </tr>
              ) : data?.payments && data.payments.length > 0 ? (
                data.payments.map((p) => {
                  const receiptNo = p.receiptNumber || `REC-${p.id.slice(0, 8).toUpperCase()}`;
                  const methodStr = formatPaymentMethodLabel(p);
                  const refStr = p.transactionReference || p.reference || "—";
                  const dateVal = p.paymentDate || p.createdAt;

                  return (
                    <tr key={p.id} className="hover:bg-[#ebe3d7]/20 transition">
                      <td className="px-4 py-4 font-mono font-bold text-[#1e382b] whitespace-nowrap">{receiptNo}</td>
                      <td className="px-4 py-4 font-mono text-xs font-medium text-[#1f2421] whitespace-nowrap">
                        {p.booking?.bookingNumber || "—"}
                      </td>
                      <td className="px-4 py-4">
                        <p className="font-semibold text-xs text-[#1f2421]">{p.booking?.customerName || "Customer"}</p>
                        <p className="text-[11px] text-[#7a6f60] font-medium">{p.booking?.hall?.name || brandSettings.hallName || "My Hall"}</p>
                      </td>
                      <td className="px-4 py-4 whitespace-nowrap">
                        <span className="rounded-md bg-white border border-[#d6cec3] px-2.5 py-1 text-[11px] font-semibold text-[#1f2421]">
                          {methodStr}
                        </span>
                      </td>
                      <td className="px-4 py-4 font-mono text-[11px] text-[#7a6f60]">
                        {refStr}
                      </td>
                      <td className="px-4 py-4 font-mono text-xs text-[#7a6f60] whitespace-nowrap">
                        {new Date(dateVal).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                      </td>
                      <td className="px-4 py-4 text-right font-bold text-xs text-emerald-800 whitespace-nowrap">
                        PKR {Number(p.amount).toLocaleString()}
                      </td>
                      <td className="px-4 py-4 text-right whitespace-nowrap">
                        {canViewReceipts ? (
                          <div className="flex items-center justify-end gap-3">
                            <button
                              onClick={() => setSelectedPayment(p)}
                              className="rounded-md border border-[#d6cec3] bg-white hover:bg-[#ebe3d7] px-3 py-1 text-xs font-semibold text-[#1f2421] transition cursor-pointer"
                            >
                              Receipt
                            </button>
                          </div>
                        ) : (
                          <span className="text-[11px] text-[#7a6f60]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-xs text-[#7a6f60] font-medium">
                    {emptyText}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
        {data?.pagination && data.pagination.totalPages > 1 && (
          <div className="flex items-center justify-between border-t border-[#e5ded4] px-5 py-3.5 bg-[#faf7f2]">
            <span className="text-xs text-[#7a6f60] font-medium">
              Page {data.pagination.page} of {data.pagination.totalPages} ({data.pagination.total} total)
            </span>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-[#d6cec3] bg-white px-3 py-1.5 text-xs font-semibold text-[#1f2421] hover:bg-[#ebe3d7] disabled:opacity-40 transition cursor-pointer"
              >
                Previous
              </button>
              <button
                disabled={page >= data.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-[#d6cec3] bg-white px-3 py-1.5 text-xs font-semibold text-[#1f2421] hover:bg-[#ebe3d7] disabled:opacity-40 transition cursor-pointer"
              >
                Next
              </button>
            </div>
          </div>
        )}
      </div>

      {/* ============================================================== */}
      {/* 5. SEPARATE WAIVER & DISCOUNT RECORDS SECTION (Never Receipted) */}
      {/* ============================================================== */}
      <div className="rounded-2xl border border-amber-200 bg-[#faf7f2] overflow-hidden shadow-2xs">
        <div className="border-b border-amber-200 bg-amber-50/70 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <BadgePercent className="h-4 w-4 text-amber-800" />
            <div>
              <h3 className="font-serif text-base text-[#1f2421] font-normal">
                Separate Waiver & Discount Records
              </h3>
              <p className="text-[11px] text-[#7a6f60]">
                Waived amounts granted per booking (apply waivers from each booking&apos;s 3-dot menu or details)
              </p>
            </div>
          </div>
          <span className="rounded-full border border-amber-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
            No Payment Receipt Issued
          </span>
        </div>

        {/* Mobile Waivers View */}
        <div className="md:hidden divide-y divide-[#e5ded4]">
          {waiversList.length > 0 ? (
            waiversList.map((w) => (
              <div key={w.id} className="p-4 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-[#1f2421]">{w.bookingNumber}</span>
                  <span className="font-bold text-amber-800">PKR {Number(w.amount).toLocaleString()}</span>
                </div>
                <p className="font-semibold text-[#1f2421]">{w.customerName}</p>
                <p className="text-[11px] text-[#7a6f60]">
                  Reason: <strong className="text-[#1f2421]">{w.reason}</strong>
                </p>
                <div className="flex justify-between text-[11px] text-[#7a6f60]">
                  <span>Owner: {w.ownerName}</span>
                  <span className="font-mono">
                    {new Date(w.waivedAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                  </span>
                </div>
              </div>
            ))
          ) : (
            <div className="py-8 text-center text-xs text-[#7a6f60]">
              No waived balance records found.
            </div>
          )}
        </div>

        {/* Desktop Waivers Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs text-[#1f2421]">
            <thead className="bg-[#faf7f2] text-[11px] font-bold uppercase tracking-wider text-[#7a6f60] border-b border-[#e5ded4] select-none">
              <tr>
                <th className="px-4 py-3">Booking #</th>
                <th className="px-4 py-3">Customer</th>
                <th className="px-4 py-3">Waiver Reason</th>
                <th className="px-4 py-3">Owner</th>
                <th className="px-4 py-3">Waived Date</th>
                <th className="px-4 py-3 text-right">Waived Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5ded4]">
              {waiversList.length > 0 ? (
                waiversList.map((w) => (
                  <tr key={w.id} className="hover:bg-amber-50/40 transition">
                    <td className="px-4 py-3.5 font-mono font-bold text-[#1f2421]">{w.bookingNumber}</td>
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-[#1f2421]">{w.customerName}</p>
                      <p className="text-[11px] text-[#7a6f60]">{w.hallName}</p>
                    </td>
                    <td className="px-4 py-3.5 font-medium text-amber-900">{w.reason}</td>
                    <td className="px-4 py-3.5 text-[#1f2421] font-medium">{w.ownerName}</td>
                    <td className="px-4 py-3.5 font-mono text-[#7a6f60]">
                      {new Date(w.waivedAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                    </td>
                    <td className="px-4 py-3.5 text-right font-bold text-amber-800">
                      PKR {Number(w.amount).toLocaleString()}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={6} className="px-5 py-8 text-center text-xs text-[#7a6f60]">
                    No waived balance records found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 5b. SEPARATE REFUND RECORDS SECTION (Preserves Original Receipts) */}
      {/* ============================================================== */}
      <div className="rounded-2xl border border-sky-200 bg-[#faf7f2] overflow-hidden shadow-2xs">
        <div className="border-b border-sky-200 bg-sky-50/70 px-5 py-3.5 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <RotateCcw className="h-4 w-4 text-sky-800" />
            <div>
              <h3 className="font-serif text-base text-[#1f2421] font-normal">
                Separate Refund Records
              </h3>
              <p className="text-[11px] text-[#7a6f60]">
                Refunds issued to customers (original payment receipts stay preserved; completed refunds reduce Net Income)
              </p>
            </div>
          </div>
          <span className="rounded-full border border-sky-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-sky-900">
            {refundsList.length} Refund {refundsList.length === 1 ? "Record" : "Records"}
          </span>
        </div>

        {/* Mobile Refunds View */}
        <div className="md:hidden divide-y divide-[#e5ded4]">
          {refundsList.length > 0 ? (
            refundsList.map((rf) => (
              <div key={rf.id} className="p-4 space-y-1.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-mono font-bold text-sky-900">{rf.refundNumber}</span>
                  <span className="font-bold text-sky-800">PKR {Number(rf.amount).toLocaleString()}</span>
                </div>
                <p className="font-semibold text-[#1f2421]">
                  {rf.customerName || "Customer"} · {rf.bookingNumber || "—"}
                </p>
                <p className="text-[11px] text-[#7a6f60]">
                  {rf.method} · Reason: <strong className="text-[#1f2421]">{rf.reason}</strong>
                </p>
                <div className="flex items-center justify-between text-[11px] text-[#7a6f60]">
                  <span>{rf.status === "COMPLETED" ? "Completed" : "Pending Refund"}</span>
                  <span className="font-mono">
                    {new Date(rf.refundDate).toLocaleDateString("en-GB", {
                      timeZone: "Asia/Karachi",
                      day: "2-digit",
                      month: "short",
                      year: "numeric",
                    })}
                  </span>
                </div>
                {rf.status === "PENDING" && canManagePayments && (
                  <button
                    type="button"
                    disabled={completeRefundMutation.isPending}
                    onClick={() => completeRefundMutation.mutate(rf.id)}
                    className="mt-1 w-full rounded-lg bg-[#1e382b] text-white py-1.5 text-[11px] font-semibold cursor-pointer"
                  >
                    Mark Completed
                  </button>
                )}
              </div>
            ))
          ) : (
            <div className="py-8 text-center text-xs text-[#7a6f60]">
              No refund transactions recorded.
            </div>
          )}
        </div>

        {/* Desktop Refunds Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs text-[#1f2421]">
            <thead className="bg-[#faf7f2] text-[11px] font-bold uppercase tracking-wider text-[#7a6f60] border-b border-[#e5ded4] select-none">
              <tr>
                <th className="px-4 py-3">Refund #</th>
                <th className="px-4 py-3">Booking & Customer</th>
                <th className="px-4 py-3">Method & Ref</th>
                <th className="px-4 py-3">Reason</th>
                <th className="px-4 py-3">Refund Date</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Refund Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5ded4]">
              {refundsList.length > 0 ? (
                refundsList.map((rf) => (
                  <tr key={rf.id} className="hover:bg-sky-50/40 transition">
                    <td className="px-4 py-3.5 font-mono font-bold text-sky-900">{rf.refundNumber}</td>
                    <td className="px-4 py-3.5">
                      <p className="font-semibold text-[#1f2421]">{rf.customerName || "Customer"}</p>
                      <p className="text-[11px] font-mono text-[#7a6f60]">{rf.bookingNumber || "—"}</p>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="font-medium text-[#1f2421]">{rf.method}</span>
                      {rf.referenceNumber && (
                        <span className="block font-mono text-[10px] text-[#7a6f60]">
                          Ref: {rf.referenceNumber}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-[#1f2421]">{rf.reason}</td>
                    <td className="px-4 py-3.5 font-mono text-[#7a6f60]">
                      {new Date(rf.refundDate).toLocaleDateString("en-GB", {
                        timeZone: "Asia/Karachi",
                        day: "2-digit",
                        month: "short",
                        year: "numeric",
                      })}
                    </td>
                    <td className="px-4 py-3.5">
                      {rf.status === "PENDING" ? (
                        <div className="flex items-center gap-2">
                          <span className="rounded-full border border-purple-200 bg-purple-50 px-2 py-0.5 text-[10px] font-bold text-purple-800">
                            Pending
                          </span>
                          {canManagePayments && (
                            <button
                              type="button"
                              disabled={completeRefundMutation.isPending}
                              onClick={() => completeRefundMutation.mutate(rf.id)}
                              className="rounded-md bg-[#1e382b] hover:bg-[#162a20] px-2 py-0.5 text-[10px] font-semibold text-white cursor-pointer"
                            >
                              Complete
                            </button>
                          )}
                        </div>
                      ) : (
                        <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-800">
                          Completed
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-right font-bold text-sky-900">
                      PKR {Number(rf.amount).toLocaleString()}
                    </td>
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={7} className="px-5 py-8 text-center text-xs text-[#7a6f60]">
                    No refund transactions recorded.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 6. RECORD PAYMENT MODAL                                        */}
      {/* ============================================================== */}
      <Modal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        maxWidth="max-w-md"
      >
        <div className="font-sans">
          <div className="flex items-center justify-between border-b border-[#e5ded4] pb-3 mb-4">
            <div>
              <h3 className="font-serif text-xl text-[#1f2421] font-normal">Record Customer Payment</h3>
              <p className="text-xs text-[#7a6f60] font-normal">Add installment towards booking</p>
            </div>
            <button
              onClick={() => setCreateModalOpen(false)}
              className="text-[#7a6f60] hover:text-[#1f2421] rounded-lg p-1 cursor-pointer"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {formError && (
            <div className="mb-4 flex items-center gap-2 rounded-xl bg-rose-50 p-3.5 text-xs text-rose-700 border border-rose-200">
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
              <span>{formError}</span>
            </div>
          )}

          <form onSubmit={handleCreateSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-bold text-[#1f2421]">Select Booking</label>
              <select
                required
                value={paymentForm.bookingId}
                onChange={(e) => setPaymentForm({ ...paymentForm, bookingId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-[#d6cec3] bg-white px-3.5 py-2 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
              >
                <option value="">-- Select Active Booking --</option>
                {bookingsData?.map((b: any) => (
                  <option key={b.id} value={b.id}>
                    {b.bookingNumber} - {b.customerName} ({b.eventDate}) [Bal: PKR{" "}
                    {Number(b.remainingAmount).toLocaleString()}]
                  </option>
                ))}
              </select>
            </div>

            {selectedBookingDetails && (
              <div className="rounded-xl bg-white border border-[#e5ded4] p-3 text-xs space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-[#7a6f60] font-medium">Total Booking Amount:</span>
                  <span className="font-bold text-[#1f2421]">
                    PKR {Number(selectedBookingDetails.totalAmount).toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between text-emerald-800">
                  <span className="font-medium">Total Paid:</span>
                  <span className="font-bold">
                    PKR {Number(selectedBookingDetails.advanceAmount).toLocaleString()}
                  </span>
                </div>
                {Number(selectedBookingDetails.waivedAmount || 0) > 0 && (
                  <div className="flex justify-between text-amber-800">
                    <span className="font-medium">Waived Amount:</span>
                    <span className="font-bold">
                      - PKR {Number(selectedBookingDetails.waivedAmount).toLocaleString()}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-[#c28e36] font-bold border-t border-[#e5ded4] pt-1.5">
                  <span>Remaining Balance:</span>
                  <span>PKR {Number(selectedBookingDetails.remainingAmount).toLocaleString()}</span>
                </div>
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[#1f2421]">Amount Paid (PKR)</label>
              <NumberInput
                required
                min={1}
                placeholder="0"
                value={paymentForm.amount === 0 || paymentForm.amount === "" ? "" : paymentForm.amount}
                onChange={(e) => setPaymentForm({ ...paymentForm, amount: e.target.value === "" ? "" : Number(e.target.value) })}
                className="mt-1 w-full rounded-lg border border-[#d6cec3] bg-white px-3.5 py-2 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-[#1f2421]">Payment Method</label>
              <select
                value={paymentForm.paymentMethod}
                onChange={(e) => setPaymentForm({ ...paymentForm, paymentMethod: e.target.value as any })}
                className="mt-1 w-full rounded-lg border border-[#d6cec3] bg-white px-3.5 py-2 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
              >
                <option value="CASH">Cash</option>
                <option value="BANK_TRANSFER">Bank Transfer</option>
                <option value="ONLINE">Online / EasyPaisa / JazzCash</option>
                <option value="CHEQUE">Bank Cheque</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-[#1f2421]">Reference / Slip # (Optional)</label>
              <input
                type="text"
                value={paymentForm.reference}
                onChange={(e) => setPaymentForm({ ...paymentForm, reference: e.target.value })}
                placeholder="e.g. Bank slip or transaction ID"
                className="mt-1 w-full rounded-lg border border-[#d6cec3] bg-white px-3.5 py-2 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2.5 pt-3 border-t border-[#e5ded4]">
              <button
                type="button"
                onClick={() => setCreateModalOpen(false)}
                className="rounded-lg border border-[#d6cec3] bg-white px-4 py-2 text-xs font-semibold text-[#1f2421] hover:bg-[#faf7f2] transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={addPaymentMutation.isPending}
                className="rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-5 py-2 text-xs font-semibold text-white disabled:opacity-50 active:scale-95 transition cursor-pointer shadow-xs"
              >
                {addPaymentMutation.isPending ? "Recording..." : "Record Payment"}
              </button>
            </div>
          </form>
        </div>
      </Modal>

      {/* ============================================================== */}
      {/* 7. RECEIPT MODAL (Actual Payment Transactions Only)            */}
      {/* ============================================================== */}
      <Modal
        isOpen={!!selectedPayment}
        onClose={() => setSelectedPayment(null)}
        maxWidth="max-w-md"
      >
        {selectedPayment && (
          <div className="printable-area font-sans">
            {/* Official Printable Header (Visible only when printed) */}
            <div className="hidden print:block border-b-2 border-[#1e382b] pb-4 mb-4">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-2xl font-serif font-bold text-[#1e382b] uppercase tracking-tight">
                    {selectedPayment.booking?.hall?.name || brandSettings.hallName || "HALLSPHERE"}
                  </h2>
                  <p className="text-xs font-bold text-[#7a6f60] uppercase tracking-wider mt-0.5">
                    Official Payment Installment Receipt
                  </p>
                  <p className="text-[11px] text-[#7a6f60] mt-0.5">
                    Venue Location: {selectedPayment.booking?.hall?.city || "Authorized Event Venue"}
                  </p>
                </div>
                <div className="text-right">
                  <span className="inline-block rounded-md bg-[#eaf5ef] border border-[#cce5d6] px-2.5 py-1 text-xs font-bold font-mono text-[#1e382b]">
                    {selectedPayment.receiptNumber || `REC-${selectedPayment.id.slice(0, 8).toUpperCase()}`}
                  </span>
                  <p className="text-[11px] text-[#7a6f60] font-mono mt-1">
                    Date: {new Date(selectedPayment.paymentDate || selectedPayment.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                  </p>
                </div>
              </div>
            </div>

            {/* Top Bar (On-screen only) */}
            <div className="flex items-center justify-between border-b border-[#e5ded4] pb-3 mb-4 print:hidden">
              <div>
                <span className="text-xs font-bold text-emerald-800">Official Payment Slip</span>
                <h3 className="font-serif text-xl text-[#1f2421] font-normal">
                  {selectedPayment.receiptNumber || `REC-${selectedPayment.id.slice(0, 8).toUpperCase()}`}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={handlePrint}
                  className="rounded-lg p-2 text-[#7a6f60] hover:bg-[#ebe3d7] transition cursor-pointer"
                  title="Print Official Slip"
                >
                  <Printer className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setSelectedPayment(null)}
                  className="text-[#7a6f60] hover:text-[#1f2421] rounded-lg p-1 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="space-y-3 text-xs">
              <div className="rounded-xl bg-white border border-[#e5ded4] p-4 space-y-2.5">
                <div className="flex justify-between">
                  <span className="text-[#7a6f60] font-medium">Customer:</span>
                  <span className="font-bold text-[#1f2421]">{selectedPayment.booking?.customerName}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#7a6f60] font-medium">Booking Number:</span>
                  <span className="font-mono font-bold text-[#1e382b]">
                    {selectedPayment.booking?.bookingNumber}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#7a6f60] font-medium">Hall Venue:</span>
                  <span className="font-semibold text-[#1f2421]">{selectedPayment.booking?.hall?.name || brandSettings.hallName || "My Hall"}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#7a6f60] font-medium">Payment Date:</span>
                  <span className="font-mono text-[#1f2421]">
                    {new Date(selectedPayment.paymentDate || selectedPayment.createdAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[#7a6f60] font-medium">Method:</span>
                  <span className="font-semibold text-[#1f2421]">{formatPaymentMethodLabel(selectedPayment)}</span>
                </div>
                {(selectedPayment.transactionReference || selectedPayment.reference) && (
                  <div className="flex justify-between">
                    <span className="text-[#7a6f60] font-medium">Reference:</span>
                    <span className="font-mono text-[#1f2421]">
                      {selectedPayment.transactionReference || selectedPayment.reference}
                    </span>
                  </div>
                )}
                <div className="border-t border-[#e5ded4] pt-2.5 flex justify-between text-sm">
                  <span className="font-bold text-[#1f2421]">Amount Paid:</span>
                  <span className="font-bold text-emerald-800">
                    PKR {Number(selectedPayment.amount).toLocaleString()}
                  </span>
                </div>
                {Number(selectedPayment.booking?.waivedAmount || 0) > 0 && (
                  <div className="flex justify-between text-xs text-amber-800">
                    <span>
                      Booking Waiver / Discount
                      {selectedPayment.booking?.waiveReason ? ` (${selectedPayment.booking.waiveReason})` : ""}:
                    </span>
                    <span className="font-bold">
                      - PKR {Number(selectedPayment.booking?.waivedAmount).toLocaleString()}
                    </span>
                  </div>
                )}
                {selectedPayment.booking && (
                  <div className="flex justify-between text-xs font-bold text-[#c28e36]">
                    <span>Booking Remaining Balance:</span>
                    <span>PKR {Number(selectedPayment.booking.remainingAmount || 0).toLocaleString()}</span>
                  </div>
                )}
              </div>

              {/* Official Printable Signatures (Visible only when printed) */}
              <div className="hidden print:block pt-8 mt-6 border-t border-[#d6cec3]">
                <div className="grid grid-cols-2 gap-12 text-center text-xs">
                  <div>
                    <div className="border-b border-[#1f2421] pb-8 mb-2" />
                    <p className="font-bold text-[#1f2421]">Received By (Accountant / Owner)</p>
                    <p className="text-[10px] text-[#7a6f60]">Official Signature & Stamp</p>
                  </div>
                  <div>
                    <div className="border-b border-[#1f2421] pb-8 mb-2" />
                    <p className="font-bold text-[#1f2421]">Paid By (Customer Signature)</p>
                  </div>
                </div>
                <p className="text-[9px] text-[#7a6f60] text-center mt-6">
                  This document serves as an official payment voucher receipt issued by HallSphere.
                </p>
              </div>
            </div>

            <div className="mt-6 flex justify-end border-t border-[#e5ded4] pt-3 print:hidden">
              <button
                onClick={() => setSelectedPayment(null)}
                className="rounded-lg border border-[#d6cec3] bg-white px-4 py-2 text-xs font-semibold text-[#1f2421] hover:bg-[#faf7f2] transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
