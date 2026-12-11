"use client";

import { ScaledSheet } from "@/components/ui/scaled-sheet";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { customerApi, Customer, CustomerLedger } from "@/services/api/customer.api";
import { DateRangeFilter, DateFilterValue } from "@/components/ui/date-range-filter";
import { computeAccountStatus, computeBookingFinancials } from "@/lib/financials";
import { formatEventTypeLabel } from "@/lib/event-types";
import { useAuth } from "@/context/auth-context";
import { PermissionGuard } from "@/components/auth/permission-guard";
import { STAFF_PERMISSIONS } from "@/lib/permissions";
import { format, parseISO } from "date-fns";
import {
  FileText,
  Phone,
  MapPin,
  X,
  Printer,
  Sun,
  Moon,
  Building2,
  CheckCircle2,
  Clock,
  RefreshCw,
  Trash2,
  BadgePercent,
} from "lucide-react";

export default function OwnerCustomersPage() {
  const { user, brandSettings, hasPermission } = useAuth();
  const canViewCustomers = hasPermission([
    STAFF_PERMISSIONS.MANAGE_BOOKINGS,
    STAFF_PERMISSIONS.MANAGE_PAYMENTS,
    STAFF_PERMISSIONS.VIEW_PAYMENT_HISTORY,
  ]);
  const canDeleteCustomers = hasPermission(STAFF_PERMISSIONS.MANAGE_BOOKINGS);
  const canPrintStatements = hasPermission([
    STAFF_PERMISSIONS.VIEW_PAYMENT_HISTORY,
    STAFF_PERMISSIONS.MANAGE_BOOKINGS,
    STAFF_PERMISSIONS.MANAGE_PAYMENTS,
  ]);
  const queryClient = useQueryClient();
  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState<DateFilterValue>({});
  const [page, setPage] = useState(1);
  const [selectedCustomerId, setSelectedCustomerId] = useState<string | null>(null);
  const [printModalCustomerId, setPrintModalCustomerId] = useState<string | null>(null);

  // Fetch customers list with aggregated ledger info
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["owner-customers", search, dateFilter.startDate || null, dateFilter.endDate || null, page],
    queryFn: async () => {
      const res = await customerApi.getAll({
        search: search.trim() || undefined,
        startDate: dateFilter.startDate || undefined,
        endDate: dateFilter.endDate || undefined,
        page,
        limit: 15,
      });
      return res as {
        customers: Customer[];
        pagination: { total: number; page: number; totalPages: number };
      };
    },
    enabled: canViewCustomers,
  });

  const invalidateAllCustomerRelated = () => {
    queryClient.invalidateQueries({ queryKey: ["owner-customers"] });
    queryClient.invalidateQueries({ queryKey: ["customer-ledger"] });
    queryClient.invalidateQueries({ queryKey: ["owner-bookings"] });
    queryClient.invalidateQueries({ queryKey: ["hall-availability"] });
    queryClient.invalidateQueries({ queryKey: ["owner-overview"] });
    queryClient.invalidateQueries({ queryKey: ["owner-payments"] });
    queryClient.invalidateQueries({ queryKey: ["owner-hall-income-breakdown"] });
  };

  const refreshMutation = useMutation({
    mutationFn: async () => {
      await customerApi.cleanupInactive().catch(() => {});
      await refetch();
    },
    onSuccess: () => {
      invalidateAllCustomerRelated();
    },
  });

  const deleteCustomerMutation = useMutation({
    mutationFn: (id: string) => customerApi.delete(id),
    onSuccess: () => {
      invalidateAllCustomerRelated();
      setSelectedCustomerId(null);
      setPrintModalCustomerId(null);
    },
    onError: (err: any) => {
      alert(err?.response?.data?.message || err?.message || "Failed to delete customer.");
    },
  });

  const handleDeleteCustomer = (c: Customer) => {
    if (
      confirm(
        `Are you sure you want to delete customer "${c.name}" (${c.phone})?\n\nThis will permanently remove this customer and any linked records.`
      )
    ) {
      deleteCustomerMutation.mutate(c.id);
    }
  };

  // Active ledger for details modal or print modal
  const activeDetailId = selectedCustomerId || printModalCustomerId;
  const { data: ledgerData, isLoading: ledgerLoading } = useQuery({
    queryKey: ["customer-ledger", activeDetailId, dateFilter.startDate || null, dateFilter.endDate || null],
    queryFn: async () => {
      if (!activeDetailId) return null;
      const res = await customerApi.getLedger(activeDetailId, {
        startDate: dateFilter.startDate || undefined,
        endDate: dateFilter.endDate || undefined,
      });
      return res as CustomerLedger;
    },
    enabled: !!activeDetailId,
  });

  // Calculate top-level financial metrics from current customers list
  const totalCustomers = data?.pagination?.total || data?.customers?.length || 0;
  const totalBilledAgg =
    data?.customers?.reduce((acc, c) => acc + (c.totalGrossAmount ?? c.totalBookingsAmount ?? 0), 0) || 0;
  const totalPaidAgg =
    data?.customers?.reduce((acc, c) => acc + (c.totalPaid ?? c.totalAdvancePaid ?? 0), 0) || 0;
  const totalWaivedAgg =
    data?.customers?.reduce((acc, c) => acc + (c.totalWaived || 0), 0) || 0;
  const totalRefundedAgg =
    data?.customers?.reduce((acc, c) => acc + (c.totalRefunded || 0), 0) || 0;
  const totalRemainingAgg =
    data?.customers?.reduce((acc, c) => acc + (c.totalRemaining || 0), 0) || 0;

  const handleTriggerPrint = () => {
    window.print();
  };

  const activeCustomer = ledgerData?.customer;
  const activeLedger = ledgerData?.ledger || {
    totalGrossBilled: ledgerData?.totalBilled || 0,
    totalWaived: 0,
    totalRefunded: 0,
    pendingRefundAmount: 0,
    totalBilled: ledgerData?.totalBilled || 0,
    totalPaid: ledgerData?.totalPaid || 0,
    totalRemaining: ledgerData?.remainingBalance || 0,
    bookingsCount: ledgerData?.bookingsCount || 0,
  };
  const activeGrossBilled = Number(activeLedger.totalGrossBilled ?? activeLedger.totalBilled ?? 0);
  const activeWaivedTotal = Number(activeLedger.totalWaived || 0);
  const activePaidTotal = Number(activeLedger.totalPaid || 0);
  const activeRefundedTotal = Number(activeLedger.totalRefunded || 0);
  const activeRemainingTotal = Number(activeLedger.totalRemaining || 0);
  const activeAccountStatus =
    activeLedger.accountStatus ||
    computeAccountStatus({
      totalBooking: activeGrossBilled,
      paid: activePaidTotal,
      waived: activeWaivedTotal,
      remaining: activeRemainingTotal,
    });
  const activeWaivers = ledgerData?.waivers || [];
  const activePayments = ledgerData?.payments || [];
  const activeRefunds = ledgerData?.refunds || [];

  if (!canViewCustomers) {
    return (
      <PermissionGuard
        required={[
          STAFF_PERMISSIONS.MANAGE_BOOKINGS,
          STAFF_PERMISSIONS.MANAGE_PAYMENTS,
          STAFF_PERMISSIONS.VIEW_PAYMENT_HISTORY,
        ]}
        title="Customers & Ledger Restricted"
      >
        {null}
      </PermissionGuard>
    );
  }

  return (
    <div className="space-y-5 select-none font-sans">
      {/* ============================================================== */}
      {/* 1. TOP HEADER ROW (Matches media_1795762388640_f310d33b)       */}
      {/* ============================================================== */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl text-[#1f2421] font-normal tracking-tight">
            Customers & Ledger Statements
          </h1>
          <p className="text-xs text-[#7a6f60] font-normal mt-0.5">
            Complete customer client directory, live account balances, booking history, and printable audit statements
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          {canDeleteCustomers && (
            <button
              type="button"
              onClick={() => refreshMutation.mutate()}
              disabled={refreshMutation.isPending || isFetching}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#d6cec3] bg-white hover:bg-[#faf7f2] px-3.5 py-2 text-xs font-semibold text-[#1f2421] transition shadow-xs cursor-pointer disabled:opacity-60"
              title="Refresh and sync customer list"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${refreshMutation.isPending || isFetching ? "animate-spin" : ""}`} />
              <span>{refreshMutation.isPending || isFetching ? "Refreshing..." : "Refresh"}</span>
            </button>
          )}

          {canPrintStatements && (
            <button
              onClick={() => {
                if (data?.customers && data.customers.length > 0) {
                  setPrintModalCustomerId(data.customers[0].id);
                }
              }}
              disabled={!data?.customers || data.customers.length === 0}
              className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#d6cec3] bg-white hover:bg-[#faf7f2] px-4 py-2 text-xs font-semibold text-[#1f2421] transition shadow-xs cursor-pointer disabled:opacity-50"
            >
              <span>Print Report</span>
            </button>
          )}
        </div>
      </div>

      {/* ============================================================== */}
      {/* 2. UNIFIED 6-METRIC KPI CARD                                   */}
      {/* ============================================================== */}
      <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-5 sm:p-6 lg:px-2 lg:py-3 grid grid-cols-2 lg:grid-cols-6 divide-y lg:divide-y-0 lg:divide-x divide-[#e5ded4] gap-4 lg:gap-0 shadow-2xs">
        {/* Col 1: Total Clients */}
        <div className="min-w-0 lg:px-3 lg:pt-0">
          <span className="text-[10px] font-bold uppercase tracking-wider lg:tracking-normal lg:block lg:leading-tight lg:min-h-[2.5em] 2xl:min-h-0 text-[#7a6f60]">
            TOTAL CLIENTS
          </span>
          <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-xl sm:text-2xl lg:text-base xl:text-lg 2xl:text-2xl text-[#1f2421] mt-1.5 lg:mt-1">
            {totalCustomers}
          </p>
          <p className="text-[11px] text-[#7a6f60] font-normal mt-1">Registered accounts</p>
        </div>

        {/* Col 2: Total Booking Amount */}
        <div className="min-w-0 lg:px-3 pt-3 lg:pt-0 lg:pt-0">
          <span className="text-[10px] font-bold uppercase tracking-wider lg:tracking-normal lg:block lg:leading-tight lg:min-h-[2.5em] 2xl:min-h-0 text-[#7a6f60]">
            TOTAL BOOKING AMOUNT
          </span>
          <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-base sm:text-xl lg:text-base xl:text-lg 2xl:text-2xl text-[#1f2421] mt-1.5 lg:mt-1">
            PKR {totalBilledAgg.toLocaleString()}
          </p>
          <p className="text-[11px] text-[#7a6f60] font-normal mt-1">Gross agreed bookings</p>
        </div>

        {/* Col 3: Total Paid */}
        <div className="min-w-0 lg:px-3 pt-3 lg:pt-0 lg:pt-0">
          <span className="text-[10px] font-bold uppercase tracking-wider lg:tracking-normal lg:block lg:leading-tight lg:min-h-[2.5em] 2xl:min-h-0 text-emerald-800">
            TOTAL PAID
          </span>
          <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-base sm:text-xl lg:text-base xl:text-lg 2xl:text-2xl text-emerald-800 mt-1.5 lg:mt-1">
            PKR {totalPaidAgg.toLocaleString()}
          </p>
          <p className="text-[11px] text-[#7a6f60] font-normal mt-1">Verified cash & bank</p>
        </div>

        {/* Col 4: Total Waived */}
        <div className="min-w-0 lg:px-3 pt-3 lg:pt-0 lg:pt-0">
          <span className="text-[10px] font-bold uppercase tracking-wider lg:tracking-normal lg:block lg:leading-tight lg:min-h-[2.5em] 2xl:min-h-0 text-amber-800">
            TOTAL WAIVED
          </span>
          <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-base sm:text-xl lg:text-base xl:text-lg 2xl:text-2xl text-amber-800 mt-1.5 lg:mt-1">
            PKR {totalWaivedAgg.toLocaleString()}
          </p>
          <p className="text-[11px] text-[#7a6f60] font-normal mt-1">Discounts / waivers</p>
        </div>

        {/* Col 5: Total Refunded */}
        <div className="min-w-0 lg:px-3 pt-3 lg:pt-0 lg:pt-0">
          <span className="text-[10px] font-bold uppercase tracking-wider lg:tracking-normal lg:block lg:leading-tight lg:min-h-[2.5em] 2xl:min-h-0 text-sky-800">
            TOTAL REFUNDED
          </span>
          <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-base sm:text-xl lg:text-base xl:text-lg 2xl:text-2xl text-sky-800 mt-1.5 lg:mt-1">
            PKR {totalRefundedAgg.toLocaleString()}
          </p>
          <p className="text-[11px] text-[#7a6f60] font-normal mt-1">Completed refunds</p>
        </div>

        {/* Col 6: Balance Due */}
        <div className="min-w-0 lg:px-3 pt-3 lg:pt-0 lg:pt-0">
          <span className="text-[10px] font-bold uppercase tracking-wider lg:tracking-normal lg:block lg:leading-tight lg:min-h-[2.5em] 2xl:min-h-0 text-[#c28e36]">
            BALANCE DUE
          </span>
          <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-base sm:text-xl lg:text-base xl:text-lg 2xl:text-2xl text-[#c28e36] mt-1.5 lg:mt-1">
            PKR {totalRemainingAgg.toLocaleString()}
          </p>
          <p className="text-[11px] text-[#7a6f60] font-normal mt-1">Pending receivable</p>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 3. SEARCH & DATE FILTER ROW (Directly on canvas above table)   */}
      {/* ============================================================== */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-1">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative w-full sm:w-72 md:w-80">
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by customer name, phone number, or CNIC..."
              className="w-full rounded-lg border border-[#d6cec3] bg-white/70 py-2 px-3.5 text-xs text-[#1f2421] placeholder-[#7a7368] focus:border-[#1e382b] focus:outline-none transition"
            />
          </div>

          <DateRangeFilter
            value={dateFilter}
            onChange={(next) => {
              setDateFilter(next);
              setPage(1);
            }}
            placeholder="Calendar"
            align="left"
          />
        </div>

        <div className="text-xs text-[#7a6f60] font-normal">
          Showing {data?.customers?.length || totalCustomers} customer records
        </div>
      </div>

      {/* ============================================================== */}
      {/* 4. CUSTOMERS TABLE CARD                                        */}
      {/* ============================================================== */}
      <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] overflow-hidden shadow-2xs">
        {/* Mobile View (< md) */}
        <div className="md:hidden divide-y divide-[#e5ded4]">
          {isLoading ? (
            <div className="py-12 flex justify-center">
              <div className="h-7 w-7 animate-spin rounded-full border-3 border-[#1e382b] border-t-transparent" />
            </div>
          ) : data?.customers && data.customers.length > 0 ? (
            data.customers.map((c) => {
              const billed = c.totalGrossAmount ?? c.totalBookingsAmount ?? 0;
              const paid = c.totalPaid ?? c.totalAdvancePaid ?? 0;
              const waived = c.totalWaived || 0;
              const refunded = c.totalRefunded || 0;
              const remaining = c.totalRemaining || 0;
              const bookingsCount = c.totalBookingsCount ?? c._count?.bookings ?? 0;
              const accountStatus =
                c.accountStatus ||
                computeAccountStatus({
                  totalBooking: billed,
                  paid,
                  waived,
                  remaining,
                });

              return (
                <div key={c.id} className="p-4 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-full bg-[#ebe3d7] text-[#1f2421] font-bold text-xs flex items-center justify-center shrink-0 uppercase">
                        {c.name ? c.name.charAt(0) : "C"}
                      </div>
                      <div>
                        <h4 className="font-bold text-xs text-[#1f2421]">{c.name}</h4>
                        <p className="text-[11px] text-[#7a6f60] font-mono">{c.phone}</p>
                      </div>
                    </div>
                    <div className="text-right">
                      <span className="text-xs text-[#1f2421] block">
                        {bookingsCount} {bookingsCount === 1 ? "Event" : "Events"}
                      </span>
                      <span
                        className={`inline-block mt-0.5 rounded-full px-2 py-0.5 text-[10px] font-semibold border ${
                          accountStatus === "Fully Paid"
                            ? "border-[#cce5d6] bg-[#eaf5ef] text-[#1e382b]"
                            : accountStatus === "Fully Settled"
                            ? "border-amber-300 bg-amber-50 text-amber-900"
                            : accountStatus === "Partially Paid"
                            ? "border-[#f4dfb6] bg-[#fef8ed] text-[#8a5d12]"
                            : accountStatus === "Unpaid"
                            ? "border-rose-200 bg-rose-50 text-rose-800"
                            : "border-[#d6cec3] bg-white text-[#7a6f60]"
                        }`}
                      >
                        {accountStatus}
                      </span>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-1.5 rounded-xl bg-white/60 p-2 text-center text-xs border border-[#e5ded4]">
                    <div>
                      <span className="text-[10px] text-[#7a6f60] font-medium">Total Booking</span>
                      <p className="font-semibold text-[#1f2421] text-xs mt-0.5">
                        PKR {billed.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#7a6f60] font-medium">Total Paid</span>
                      <p className="font-semibold text-emerald-800 text-xs mt-0.5">
                        PKR {paid.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#7a6f60] font-medium">Total Waived</span>
                      <p className="font-semibold text-amber-800 text-xs mt-0.5">
                        PKR {waived.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#7a6f60] font-medium">Total Refunded</span>
                      <p className="font-semibold text-sky-800 text-xs mt-0.5">
                        PKR {refunded.toLocaleString()}
                      </p>
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <span className="text-[10px] text-[#7a6f60] font-medium">Balance Due</span>
                      <p className="font-semibold text-[#c28e36] text-xs mt-0.5">
                        PKR {remaining.toLocaleString()}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-3 pt-1">
                    <button
                      onClick={() => setSelectedCustomerId(c.id)}
                      className="rounded-md border border-[#d6cec3] bg-white hover:bg-[#ebe3d7] px-3 py-1 text-xs font-semibold text-[#1f2421] transition cursor-pointer"
                    >
                      Ledger
                    </button>
                    {canPrintStatements && (
                      <button
                        onClick={() => setPrintModalCustomerId(c.id)}
                        className="text-xs text-[#1f2421] underline hover:text-[#1e382b] font-medium cursor-pointer"
                      >
                        Print
                      </button>
                    )}
                    {canDeleteCustomers && (
                      <button
                        type="button"
                        onClick={() => handleDeleteCustomer(c)}
                        disabled={deleteCustomerMutation.isPending}
                        className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 hover:bg-rose-100 px-2.5 py-1 text-xs font-semibold text-rose-700 transition cursor-pointer"
                        title="Delete customer"
                      >
                        <Trash2 className="h-3 w-3" />
                        <span>Delete</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="py-10 text-center text-xs text-[#7a6f60] font-medium">
              No customer accounts found matching your query.
            </div>
          )}
        </div>

        {/* Desktop Table View (Hidden on mobile) */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-left text-xs text-[#1f2421]">
            <thead className="bg-[#faf7f2] text-[11px] font-bold uppercase tracking-wider text-[#7a6f60] border-b border-[#e5ded4] select-none">
              <tr>
                <th className="px-4 py-3.5">Customer & Contact</th>
                <th className="px-4 py-3.5">Bookings</th>
                <th className="px-4 py-3.5 text-right">Total Booking Amount</th>
                <th className="px-4 py-3.5 text-right">Total Paid</th>
                <th className="px-4 py-3.5 text-right">Total Waived</th>
                <th className="px-4 py-3.5 text-right">Total Refunded</th>
                <th className="px-4 py-3.5 text-right">Balance Due</th>
                <th className="px-4 py-3.5 text-center">Account Status</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5ded4]">
              {isLoading ? (
                <tr>
                  <td colSpan={9} className="px-5 py-12 text-center text-xs text-[#7a6f60]">
                    <div className="flex justify-center">
                      <div className="h-7 w-7 animate-spin rounded-full border-3 border-[#1e382b] border-t-transparent" />
                    </div>
                  </td>
                </tr>
              ) : data?.customers && data.customers.length > 0 ? (
                data.customers.map((c) => {
                  const billed = c.totalGrossAmount ?? c.totalBookingsAmount ?? 0;
                  const paid = c.totalPaid ?? c.totalAdvancePaid ?? 0;
                  const waived = c.totalWaived || 0;
                  const refunded = c.totalRefunded || 0;
                  const remaining = c.totalRemaining || 0;
                  const bookingsCount = c.totalBookingsCount ?? c._count?.bookings ?? 0;
                  const accountStatus =
                    c.accountStatus ||
                    computeAccountStatus({
                      totalBooking: billed,
                      paid,
                      waived,
                      remaining,
                    });

                  return (
                    <tr key={c.id} className="hover:bg-[#ebe3d7]/20 transition">
                      {/* Customer & Contact */}
                      <td className="px-4 py-4">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-[#ebe3d7] text-[#1f2421] font-bold text-xs flex items-center justify-center shrink-0 uppercase">
                            {c.name ? c.name.charAt(0) : "C"}
                          </div>
                          <div>
                            <div className="font-bold text-xs text-[#1f2421] leading-tight">
                              {c.name}
                            </div>
                            <div className="text-[11px] text-[#7a6f60] font-mono mt-0.5">
                              {c.phone}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Bookings */}
                      <td className="px-4 py-4 text-xs text-[#1f2421] font-normal whitespace-nowrap">
                        {bookingsCount} {bookingsCount === 1 ? "Event" : "Events"}
                      </td>

                      {/* Total Booking Amount */}
                      <td className="px-4 py-4 text-right font-semibold text-[#1f2421] whitespace-nowrap">
                        PKR {billed.toLocaleString()}
                      </td>

                      {/* Total Paid */}
                      <td className="px-4 py-4 text-right font-semibold text-emerald-800 whitespace-nowrap">
                        PKR {paid.toLocaleString()}
                      </td>

                      {/* Total Waived */}
                      <td className="px-4 py-4 text-right font-semibold text-amber-800 whitespace-nowrap">
                        PKR {waived.toLocaleString()}
                      </td>

                      {/* Total Refunded */}
                      <td className="px-4 py-4 text-right font-semibold text-sky-800 whitespace-nowrap">
                        PKR {refunded.toLocaleString()}
                      </td>

                      {/* Balance Due */}
                      <td className="px-4 py-4 text-right font-semibold text-[#c28e36] whitespace-nowrap">
                        PKR {remaining.toLocaleString()}
                      </td>

                      {/* Account Status */}
                      <td className="px-4 py-4 text-center whitespace-nowrap">
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] font-semibold ${
                            accountStatus === "Fully Paid"
                              ? "border-[#cce5d6] bg-[#eaf5ef] text-[#1e382b]"
                              : accountStatus === "Fully Settled"
                              ? "border-amber-300 bg-amber-50 text-amber-900"
                              : accountStatus === "Partially Paid"
                              ? "border-[#f4dfb6] bg-[#fef8ed] text-[#8a5d12]"
                              : accountStatus === "Unpaid"
                              ? "border-rose-200 bg-rose-50 text-rose-800"
                              : "border-[#d6cec3] bg-white text-[#7a6f60]"
                          }`}
                        >
                          {accountStatus}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="px-4 py-4 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-2.5">
                          <button
                            onClick={() => setSelectedCustomerId(c.id)}
                            className="rounded-md border border-[#d6cec3] bg-white hover:bg-[#ebe3d7] px-3 py-1 text-xs font-semibold text-[#1f2421] transition cursor-pointer"
                          >
                            Ledger
                          </button>
                          {canPrintStatements && (
                            <button
                              onClick={() => setPrintModalCustomerId(c.id)}
                              className="text-xs text-[#1f2421] underline hover:text-[#1e382b] font-medium cursor-pointer"
                            >
                              Print
                            </button>
                          )}
                          {canDeleteCustomers && (
                            <button
                              type="button"
                              onClick={() => handleDeleteCustomer(c)}
                              disabled={deleteCustomerMutation.isPending}
                              className="inline-flex items-center justify-center rounded-md border border-rose-200 bg-rose-50 hover:bg-rose-100 p-1.5 text-rose-700 transition cursor-pointer"
                              title="Delete customer"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={9} className="px-5 py-10 text-center text-xs text-[#7a6f60] font-medium">
                    No customer accounts found matching your query.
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
              Page {data.pagination.page} of {data.pagination.totalPages} ({data.pagination.total} total clients)
            </span>
            <div className="flex gap-2">
              <button
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(p - 1, 1))}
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
      {/* 5. INTERACTIVE CUSTOMER LEDGER MODAL                           */}
      {/* ============================================================== */}
      {selectedCustomerId && (
        <div
          className="fixed inset-0 z-50 bg-black/40 backdrop-blur-xs flex items-center justify-center p-3 sm:p-5 no-print"
          onClick={() => setSelectedCustomerId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl max-h-[92vh] bg-[#faf7f2] rounded-2xl border border-[#e5ded4] flex flex-col overflow-hidden animate-fadeIn shadow-xl"
          >
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-[#e5ded4] flex items-center justify-between bg-white">
              <div className="flex items-center gap-3">
                <div className="h-9 w-9 rounded-xl bg-[#ebe3d7] text-[#1e382b] flex items-center justify-center font-bold text-sm">
                  <FileText className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="font-serif text-lg text-[#1f2421] font-normal leading-tight">
                    Customer Account Ledger
                  </h3>
                  <p className="text-xs text-[#7a6f60] font-normal">
                    Official booking statements and payment audit record
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    const id = selectedCustomerId;
                    setSelectedCustomerId(null);
                    setPrintModalCustomerId(id);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#1e382b] hover:bg-[#162a20] text-white text-xs font-semibold transition cursor-pointer shadow-xs"
                >
                  <Printer className="h-3.5 w-3.5" />
                  <span>Print Statement</span>
                </button>
                <button
                  onClick={() => setSelectedCustomerId(null)}
                  className="rounded-lg p-1.5 text-[#7a6f60] hover:text-[#1f2421] hover:bg-[#ebe3d7] transition cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Modal Body */}
            <div className="p-6 overflow-y-auto space-y-6 flex-1">
              {ledgerLoading ? (
                <div className="py-20 text-center">
                  <div className="h-8 w-8 animate-spin rounded-full border-3 border-[#1e382b] border-t-transparent mx-auto" />
                  <p className="text-xs font-bold text-[#7a6f60] mt-3">Loading customer statement...</p>
                </div>
              ) : activeCustomer ? (
                <>
                  {/* Customer Info Card */}
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 p-5 rounded-xl bg-white border border-[#e5ded4]">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#7a6f60]">
                        Customer Name
                      </span>
                      <h4 className="text-base font-bold text-[#1f2421] mt-0.5">
                        {activeCustomer.name}
                      </h4>
                      <div className="flex items-center gap-1.5 text-xs text-[#7a6f60] mt-1">
                        <Phone className="h-3.5 w-3.5 text-[#7a6f60]" />
                        <span className="font-mono">{activeCustomer.phone}</span>
                      </div>
                    </div>

                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#7a6f60]">
                        CNIC / National ID
                      </span>
                      <p className="text-sm font-mono font-semibold text-[#1f2421] mt-0.5">
                        {activeCustomer.cnic || "Not provided"}
                      </p>
                      {activeCustomer.address && (
                        <div className="flex items-start gap-1.5 text-xs text-[#7a6f60] mt-1">
                          <MapPin className="h-3.5 w-3.5 text-[#7a6f60] shrink-0 mt-0.5" />
                          <span className="truncate">{activeCustomer.address}</span>
                        </div>
                      )}
                    </div>

                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#7a6f60]">
                        Account Status
                      </span>
                      <div className="mt-1">
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold border ${
                            activeAccountStatus === "Fully Paid"
                              ? "border-[#cce5d6] bg-[#eaf5ef] text-[#1e382b]"
                              : activeAccountStatus === "Fully Settled"
                              ? "border-amber-300 bg-amber-50 text-amber-900"
                              : activeAccountStatus === "Partially Paid"
                              ? "border-[#f4dfb6] bg-[#fef8ed] text-[#8a5d12]"
                              : activeAccountStatus === "Unpaid"
                              ? "border-rose-200 bg-rose-50 text-rose-800"
                              : "border-[#d6cec3] bg-white text-[#1f2421]"
                          }`}
                        >
                          {activeRemainingTotal <= 0 ? (
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                          ) : (
                            <Clock className="h-3.5 w-3.5 text-amber-600" />
                          )}
                          <span>{activeAccountStatus}</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Financial Statement Bar */}
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 p-4 rounded-xl bg-[#1e382b] text-white">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-white/70">
                        Total Booking Amount
                      </span>
                      <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-base sm:text-lg mt-0.5">
                        PKR {activeGrossBilled.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-white/70">
                        Total Paid
                      </span>
                      <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-base sm:text-lg text-emerald-300 mt-0.5">
                        PKR {activePaidTotal.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300">
                        Total Waived
                      </span>
                      <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-base sm:text-lg text-amber-300 mt-0.5">
                        PKR {activeWaivedTotal.toLocaleString()}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-sky-200">
                        Total Refunded
                      </span>
                      <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-base sm:text-lg text-sky-200 mt-0.5">
                        PKR {activeRefundedTotal.toLocaleString()}
                      </p>
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#c28e36]">
                        Balance Due
                      </span>
                      <p className="font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-base sm:text-lg text-[#c28e36] mt-0.5">
                        PKR {activeRemainingTotal.toLocaleString()}
                      </p>
                    </div>
                  </div>

                  {/* Bookings / Event Ledger List */}
                  <div>
                    <h5 className="text-xs font-bold uppercase tracking-wider text-[#7a6f60] mb-2.5">
                      Event Reservations ({ledgerData?.bookings?.length || 0})
                    </h5>

                    <div className="rounded-xl border border-[#e5ded4] bg-white overflow-hidden">
                      <table className="w-full text-left text-xs text-[#1f2421]">
                        <thead className="bg-[#faf7f2] font-bold uppercase text-[10px] text-[#7a6f60] border-b border-[#e5ded4]">
                          <tr>
                            <th className="px-4 py-3">Event Date & Session</th>
                            <th className="px-4 py-3">Hall / Event</th>
                            <th className="px-4 py-3 text-right">Total Booking</th>
                            <th className="px-4 py-3 text-right">Total Paid</th>
                            <th className="px-4 py-3 text-right">Waived</th>
                            <th className="px-4 py-3 text-right">Balance Due</th>
                            <th className="px-4 py-3 text-center">Payment Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#e5ded4]">
                          {ledgerData?.bookings && ledgerData.bookings.length > 0 ? (
                            ledgerData.bookings.map((b: any) => {
                              const fin = computeBookingFinancials(b);
                              const isNight = b.notes?.includes("[SESSION:NIGHT]");
                              return (
                                <tr key={b.id} className="hover:bg-[#ebe3d7]/20">
                                  <td className="px-4 py-3">
                                    <div className="font-bold text-[#1f2421]">
                                      {b.eventDate ? format(parseISO(b.eventDate), "dd MMM yyyy") : "—"}
                                    </div>
                                    <div className="flex items-center gap-1 text-[11px] font-medium text-[#7a6f60] mt-0.5">
                                      {!isNight ? (
                                        <>
                                          <Sun className="h-3 w-3 text-amber-500" />
                                          <span>Day Session</span>
                                        </>
                                      ) : (
                                        <>
                                          <Moon className="h-3 w-3 text-indigo-500" />
                                          <span>Night Session</span>
                                        </>
                                      )}
                                    </div>
                                  </td>

                                  <td className="px-4 py-3">
                                    <div className="font-semibold text-[#1f2421]">
                                      {b.hall?.name || brandSettings.hallName || "Chamkani Hall"}
                                    </div>
                                    <div className="text-[11px] text-[#7a6f60] font-mono">
                                      {b.bookingNumber} · {formatEventTypeLabel(b.eventType)}
                                    </div>
                                  </td>

                                  <td className="px-4 py-3 text-right font-bold text-[#1f2421]">
                                    PKR {fin.totalBooking.toLocaleString()}
                                  </td>

                                  <td className="px-4 py-3 text-right font-semibold text-emerald-800">
                                    PKR {fin.paid.toLocaleString()}
                                  </td>

                                  <td className="px-4 py-3 text-right font-semibold text-amber-800">
                                    PKR {fin.waived.toLocaleString()}
                                  </td>

                                  <td className="px-4 py-3 text-right font-semibold text-[#c28e36]">
                                    PKR {fin.remaining.toLocaleString()}
                                  </td>

                                  <td className="px-4 py-3 text-center">
                                    <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold border border-[#e5ded4] bg-[#faf7f2] text-[#1f2421]">
                                      {fin.paymentStatus}
                                    </span>
                                  </td>
                                </tr>
                              );
                            })
                          ) : (
                            <tr>
                              <td colSpan={7} className="px-4 py-8 text-center text-[#7a6f60]">
                                No booking records recorded for this customer.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Complete Customer Payment History */}
                  <div>
                    <h5 className="text-xs font-bold uppercase tracking-wider text-[#1e382b] mb-2">
                      Payment Transaction History ({activePayments.length})
                    </h5>
                    <div className="rounded-xl border border-[#e5ded4] bg-white overflow-hidden">
                      <table className="w-full text-left text-xs text-[#1f2421]">
                        <thead className="bg-[#faf7f2] font-bold uppercase text-[10px] text-[#7a6f60] border-b border-[#e5ded4]">
                          <tr>
                            <th className="px-4 py-2.5">Payment Date</th>
                            <th className="px-4 py-2.5">Booking #</th>
                            <th className="px-4 py-2.5">Method & Ref</th>
                            <th className="px-4 py-2.5">Status</th>
                            <th className="px-4 py-2.5 text-right">Amount Received</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#e5ded4]">
                          {activePayments.length > 0 ? (
                            activePayments.map((p: any) => (
                              <tr key={p.id}>
                                <td className="px-4 py-2.5 font-mono text-[#7a6f60]">
                                  {new Date(p.paymentDate || p.createdAt).toLocaleDateString("en-GB", {
                                    timeZone: "Asia/Karachi",
                                    day: "2-digit",
                                    month: "short",
                                    year: "numeric",
                                  })}
                                </td>
                                <td className="px-4 py-2.5 font-mono font-bold text-[#1f2421]">
                                  {p.bookingNumber || "—"}
                                </td>
                                <td className="px-4 py-2.5">
                                  <span>{p.method}</span>
                                  {p.transactionReference && (
                                    <span className="ml-1.5 text-[10px] font-mono text-[#7a6f60]">
                                      ({p.transactionReference})
                                    </span>
                                  )}
                                </td>
                                <td className="px-4 py-2.5">
                                  <span className="inline-flex rounded-full px-2 py-0.5 text-[10px] font-semibold border border-[#cce5d6] bg-[#eaf5ef] text-[#1e382b]">
                                    {p.status || "COMPLETED"}
                                  </span>
                                </td>
                                <td className="px-4 py-2.5 text-right font-bold text-emerald-800">
                                  PKR {Number(p.amount || 0).toLocaleString()}
                                </td>
                              </tr>
                            ))
                          ) : (
                            <tr>
                              <td colSpan={5} className="px-4 py-6 text-center text-[#7a6f60]">
                                No payment transactions recorded for this customer.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* Separate Refund History */}
                  {activeRefunds.length > 0 && (
                    <div>
                      <h5 className="text-xs font-bold uppercase tracking-wider text-sky-800 mb-2">
                        Refund Transactions ({activeRefunds.length})
                      </h5>
                      <div className="rounded-xl border border-sky-200 bg-sky-50/50 overflow-hidden">
                        <table className="w-full text-left text-xs text-[#1f2421]">
                          <thead className="bg-sky-100/70 font-bold uppercase text-[10px] text-sky-900 border-b border-sky-200">
                            <tr>
                              <th className="px-4 py-2.5">Refund #</th>
                              <th className="px-4 py-2.5">Booking #</th>
                              <th className="px-4 py-2.5">Date</th>
                              <th className="px-4 py-2.5">Method & Reason</th>
                              <th className="px-4 py-2.5">Status</th>
                              <th className="px-4 py-2.5 text-right">Refund Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-sky-200/70">
                            {activeRefunds.map((rf: any) => (
                              <tr key={rf.id}>
                                <td className="px-4 py-2.5 font-mono font-bold text-sky-950">{rf.refundNumber}</td>
                                <td className="px-4 py-2.5 font-mono text-[#1f2421]">{rf.bookingNumber}</td>
                                <td className="px-4 py-2.5 font-mono text-sky-900">
                                  {new Date(rf.refundDate).toLocaleDateString("en-GB", {
                                    timeZone: "Asia/Karachi",
                                    day: "2-digit",
                                    month: "short",
                                    year: "numeric",
                                  })}
                                </td>
                                <td className="px-4 py-2.5 text-sky-950">
                                  {rf.method} · {rf.reason}
                                </td>
                                <td className="px-4 py-2.5 font-semibold">
                                  {rf.status === "COMPLETED" ? "Completed" : "Pending Refund"}
                                </td>
                                <td className="px-4 py-2.5 text-right font-bold text-sky-900">
                                  PKR {Number(rf.amount || 0).toLocaleString()}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}

                  {/* Separate Waived Amounts / Discount Entries */}
                  {activeWaivers.length > 0 && (
                    <div>
                      <h5 className="text-xs font-bold uppercase tracking-wider text-amber-800 mb-2 flex items-center gap-1.5">
                        <BadgePercent className="h-3.5 w-3.5" />
                        <span>Waived Balances & Discounts (Separate Entries — Not Received Cash)</span>
                      </h5>
                      <div className="rounded-xl border border-amber-200 bg-amber-50/60 overflow-hidden">
                        <table className="w-full text-left text-xs text-[#1f2421]">
                          <thead className="bg-amber-100/60 font-bold uppercase text-[10px] text-amber-900 border-b border-amber-200">
                            <tr>
                              <th className="px-4 py-2.5">Booking #</th>
                              <th className="px-4 py-2.5">Reason</th>
                              <th className="px-4 py-2.5">Date</th>
                              <th className="px-4 py-2.5">Owner</th>
                              <th className="px-4 py-2.5 text-right">Waived Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-amber-200/70">
                            {activeWaivers.map((w) => (
                              <tr key={w.id}>
                                <td className="px-4 py-2.5 font-mono font-bold text-amber-950">{w.bookingNumber}</td>
                                <td className="px-4 py-2.5 font-medium text-amber-900">{w.reason}</td>
                                <td className="px-4 py-2.5 font-mono text-amber-800">
                                  {w.waivedAt ? new Date(w.waivedAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—"}
                                </td>
                                <td className="px-4 py-2.5 text-amber-900">{w.ownerName}</td>
                                <td className="px-4 py-2.5 text-right font-bold text-amber-900">
                                  PKR {Number(w.amount).toLocaleString()}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </>
              ) : null}
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-3.5 border-t border-[#e5ded4] bg-white flex items-center justify-between">
              <span className="text-xs text-[#7a6f60] font-normal">
                System statement generated for {activeCustomer?.name || "Customer"}
              </span>
              <button
                onClick={() => setSelectedCustomerId(null)}
                className="px-4 py-2 rounded-lg border border-[#d6cec3] bg-white hover:bg-[#ebe3d7] text-[#1f2421] text-xs font-semibold transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 6. DEDICATED PRINTABLE A4 CUSTOMER REPORT MODAL & SHEET        */}
      {/* ============================================================== */}
      {printModalCustomerId && (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6 overflow-y-auto print:static print:block print:bg-transparent print:backdrop-blur-none print:p-0 print:overflow-visible"
          onClick={() => setPrintModalCustomerId(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-4xl bg-white rounded-2xl border border-[#e5ded4] flex flex-col overflow-hidden my-auto animate-fadeIn shadow-2xl"
          >
            {/* Modal Controls Bar (Hidden during actual print) */}
            <div className="px-4 sm:px-6 py-3 sm:py-4 border-b border-[#e5ded4] bg-[#faf7f2] flex items-center justify-between gap-3 no-print">
              <div className="flex items-center gap-2 min-w-0">
                <Printer className="h-4 w-4 shrink-0 text-[#1e382b]" />
                <div className="min-w-0">
                  <p className="text-sm font-bold text-[#1f2421] leading-tight truncate">Customer Ledger Statement</p>
                  <p className="text-[11px] text-[#7a6f60] leading-tight">A4 print preview</p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={handleTriggerPrint}
                  className="inline-flex items-center gap-2 px-3.5 sm:px-4 py-2 rounded-lg bg-[#1e382b] hover:bg-[#162a20] text-white text-xs font-semibold transition cursor-pointer shadow-xs whitespace-nowrap"
                >
                  <Printer className="h-4 w-4" />
                  <span className="sm:hidden">Print</span>
                  <span className="hidden sm:inline">Print Document</span>
                </button>
                <button
                  onClick={() => setPrintModalCustomerId(null)}
                  className="rounded-lg p-2 text-[#7a6f60] hover:text-[#1f2421] hover:bg-[#ebe3d7] transition cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Printable Document Container */}
            <div className="p-2 sm:p-6 lg:p-10 bg-[#ebe3d7]/30 overflow-y-auto max-h-[80vh] flex justify-center">
              {ledgerLoading ? (
                <div className="py-20 text-center">
                  <div className="h-8 w-8 animate-spin rounded-full border-3 border-[#1e382b] border-t-transparent mx-auto" />
                  <p className="text-xs font-bold text-[#7a6f60] mt-3">Preparing statement...</p>
                </div>
              ) : (
                /* The exact A4 sheet rendered on paper or PDF (scaled to fit small screens on screen only) */
                <ScaledSheet className="max-w-[210mm]">
                <div
                  id="printable-customer-ledger"
                  className="printable-area w-full bg-white text-[#1f2421] p-10 rounded-xl border border-[#e5ded4]"
                >
                  {/* Document Header with Official Branding */}
                  <div className="border-b-2 border-[#1e382b] pb-6 mb-6">
                    <div className="flex items-start justify-between">
                      {/* Left: Hall Logo & Info */}
                      <div className="flex items-center gap-3.5">
                        {brandSettings.logoUrl ? (
                          <img
                            src={brandSettings.logoUrl}
                            alt="Logo"
                            className="h-14 w-14 object-cover rounded-xl border border-[#e5ded4]"
                          />
                        ) : (
                          <div className="h-14 w-14 rounded-xl bg-[#1e382b] text-white flex items-center justify-center font-bold text-2xl">
                            <Building2 className="h-8 w-8" />
                          </div>
                        )}
                        <div>
                          <h2 className="text-2xl font-serif text-[#1f2421] uppercase tracking-tight font-normal">
                            {brandSettings.hallName || "CHAMKANI GATHERING HALL"}
                          </h2>
                          <p className="text-xs font-bold text-[#7a6f60] uppercase tracking-wider mt-0.5">
                            Official Banquet & Event Reservations Management
                          </p>
                          <p className="text-xs text-[#7a6f60] mt-1">
                            Contact: {user?.phone || "+92 300 0000000"} | {user?.email || "info@gatheringhall.com"}
                          </p>
                        </div>
                      </div>

                      {/* Right: Statement Metadata */}
                      <div className="text-right">
                        <span className="inline-block px-3 py-1 rounded-full bg-[#1e382b] text-white text-[10px] font-bold uppercase tracking-widest mb-1.5">
                          CLIENT LEDGER
                        </span>
                        <div className="text-xs font-bold text-[#1f2421]">
                          Ref: STMT-{activeCustomer?.id?.substring(0, 8).toUpperCase() || "0000"}
                        </div>
                        <div className="text-xs text-[#7a6f60] mt-0.5">
                          Issued: {format(new Date(), "dd MMMM yyyy, hh:mm a")}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Customer Information Box */}
                  <div className="grid grid-cols-2 gap-6 p-4 rounded-xl bg-[#faf7f2] border border-[#e5ded4] mb-6 text-xs">
                    <div>
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#7a6f60] block mb-1">
                        Client Details / Bill-To
                      </span>
                      <h3 className="text-base font-bold text-[#1f2421] leading-tight">
                        {activeCustomer?.name}
                      </h3>
                      <p className="font-mono font-bold text-[#1f2421] mt-1">
                        Phone: {activeCustomer?.phone}
                      </p>
                      {activeCustomer?.cnic && (
                        <p className="font-mono text-[#7a6f60] mt-0.5">
                          CNIC: {activeCustomer.cnic}
                        </p>
                      )}
                      {activeCustomer?.address && (
                        <p className="text-[#7a6f60] mt-0.5">
                          Address: {activeCustomer.address}
                        </p>
                      )}
                    </div>

                    <div className="text-right">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-[#7a6f60] block mb-1">
                        Account Status
                      </span>
                      <div className="mt-1">
                        <span
                          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
                            activeAccountStatus === "Fully Paid"
                              ? "bg-emerald-100 text-emerald-800 border-emerald-300"
                              : activeAccountStatus === "Fully Settled"
                              ? "bg-amber-100 text-amber-900 border-amber-300"
                              : "bg-amber-50 text-amber-900 border-amber-200"
                          }`}
                        >
                          {activeAccountStatus.toUpperCase()}
                        </span>
                      </div>
                      <p className="text-xs text-[#7a6f60] mt-2">
                        Total Recorded Bookings: <strong>{activeLedger.bookingsCount}</strong>
                      </p>
                    </div>
                  </div>

                  {/* Audit Ledger Table */}
                  <table className="w-full text-left text-xs mb-6">
                    <thead className="bg-[#faf7f2] font-bold uppercase text-[10px] text-[#7a6f60] border-b border-[#e5ded4]">
                      <tr>
                        <th className="px-3 py-2.5">Date & Session</th>
                        <th className="px-3 py-2.5">Hall Venue</th>
                        <th className="px-3 py-2.5">Event Type</th>
                        <th className="px-3 py-2.5 text-right">Total Booking</th>
                        <th className="px-3 py-2.5 text-right">Total Paid</th>
                        <th className="px-3 py-2.5 text-right">Waived</th>
                        <th className="px-3 py-2.5 text-right">Balance Due</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e5ded4]">
                      {ledgerData?.bookings && ledgerData.bookings.length > 0 ? (
                        ledgerData.bookings.map((b: any) => {
                          const fin = computeBookingFinancials(b);
                          const isNight = b.notes?.includes("[SESSION:NIGHT]");
                          return (
                            <tr key={b.id}>
                              <td className="px-3 py-2.5">
                                <span className="font-bold text-[#1f2421]">
                                  {b.eventDate ? format(parseISO(b.eventDate), "dd MMM yyyy") : "—"}
                                </span>
                                <span className="block text-[10px] text-[#7a6f60]">
                                  {!isNight ? "Day Session" : "Night Session"}
                                </span>
                              </td>
                              <td className="px-3 py-2.5 font-semibold text-[#1f2421]">
                                {b.hall?.name || brandSettings.hallName || "Chamkani Hall"}
                              </td>
                              <td className="px-3 py-2.5 text-[#7a6f60]">
                                {formatEventTypeLabel(b.eventType)}
                              </td>
                              <td className="px-3 py-2.5 text-right font-bold text-[#1f2421]">
                                PKR {fin.totalBooking.toLocaleString()}
                              </td>
                              <td className="px-3 py-2.5 text-right font-bold text-emerald-800">
                                PKR {fin.paid.toLocaleString()}
                              </td>
                              <td className="px-3 py-2.5 text-right font-bold text-amber-800">
                                PKR {fin.waived.toLocaleString()}
                              </td>
                              <td className="px-3 py-2.5 text-right font-bold text-[#c28e36]">
                                PKR {fin.remaining.toLocaleString()}
                              </td>
                            </tr>
                          );
                        })
                      ) : (
                        <tr>
                          <td colSpan={7} className="px-3 py-8 text-center text-[#7a6f60]">
                            No event bookings on record for this customer.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>

                  {/* Separate Waived Balances Table in Printable Report */}
                  {activeWaivers.length > 0 && (
                    <div className="mb-6">
                      <h4 className="text-[11px] font-bold uppercase tracking-wider text-amber-800 mb-2">
                        Separate Waiver & Discount Records (Not Counted as Payments)
                      </h4>
                      <table className="w-full text-left text-xs border border-amber-200 rounded-lg overflow-hidden">
                        <thead className="bg-amber-50 font-bold uppercase text-[10px] text-amber-900 border-b border-amber-200">
                          <tr>
                            <th className="px-3 py-2">Booking #</th>
                            <th className="px-3 py-2">Reason</th>
                            <th className="px-3 py-2">Waived Date</th>
                            <th className="px-3 py-2">Authorized By</th>
                            <th className="px-3 py-2 text-right">Waived Amount</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-amber-200/70">
                          {activeWaivers.map((w) => (
                            <tr key={w.id}>
                              <td className="px-3 py-2 font-mono font-bold text-[#1f2421]">{w.bookingNumber}</td>
                              <td className="px-3 py-2 text-[#1f2421]">{w.reason}</td>
                              <td className="px-3 py-2 font-mono text-[#7a6f60]">
                                {w.waivedAt ? new Date(w.waivedAt).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" }) : "—"}
                              </td>
                              <td className="px-3 py-2 text-[#1f2421]">{w.ownerName}</td>
                              <td className="px-3 py-2 text-right font-bold text-amber-800">
                                PKR {Number(w.amount).toLocaleString()}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}

                  {/* Financial Balance Summary Footer */}
                  <div className="flex justify-end mb-8">
                    <div className="w-80 rounded-xl bg-[#faf7f2] border border-[#e5ded4] p-4 text-xs space-y-2">
                      <div className="flex justify-between">
                        <span className="text-[#7a6f60]">Total Booking Amount:</span>
                        <span className="font-bold text-[#1f2421]">
                          PKR {activeGrossBilled.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex justify-between text-emerald-800">
                        <span>Total Paid:</span>
                        <span className="font-bold">
                          PKR {activePaidTotal.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex justify-between text-amber-800">
                        <span>Total Waived:</span>
                        <span className="font-bold">
                          PKR {activeWaivedTotal.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex justify-between text-sky-800">
                        <span>Total Refunded:</span>
                        <span className="font-bold">
                          PKR {activeRefundedTotal.toLocaleString()}
                        </span>
                      </div>
                      <div className="flex justify-between text-[#c28e36] font-bold border-t border-[#e5ded4] pt-2 text-sm">
                        <span>Balance Due:</span>
                        <span>PKR {activeRemainingTotal.toLocaleString()}</span>
                      </div>
                      <div className="flex justify-between text-[#1f2421] font-semibold border-t border-[#e5ded4]/60 pt-1.5">
                        <span>Account Status:</span>
                        <span>{activeAccountStatus}</span>
                      </div>
                    </div>
                  </div>

                  {/* Signatures & Verification */}
                  <div className="grid grid-cols-2 gap-12 pt-8 border-t border-[#e5ded4] text-xs">
                    <div className="text-center">
                      <div className="border-b border-[#d6cec3] pb-8 mb-2" />
                      <span className="font-bold text-[#1f2421] block">Customer Signature</span>
                      <span className="text-[10px] text-[#7a6f60]">Acknowledged & Verified</span>
                    </div>

                    <div className="text-center">
                      <div className="border-b border-[#d6cec3] pb-8 mb-2" />
                      <span className="font-bold text-[#1f2421] block">Authorized Hall Manager</span>
                      <span className="text-[10px] text-[#7a6f60]">Official Stamp & Signature</span>
                    </div>
                  </div>
                </div>
                </ScaledSheet>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
