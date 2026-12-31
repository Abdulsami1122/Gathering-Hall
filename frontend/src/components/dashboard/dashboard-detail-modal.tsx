"use client";

import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format, parseISO, isValid } from "date-fns";
import { Modal } from "@/components/ui/modal";
import { DateRangeFilter, DateFilterValue } from "@/components/ui/date-range-filter";
import { bookingApi, Booking } from "@/services/api/booking.api";
import { paymentApi, Payment, WaiverRecord, RefundRecord } from "@/services/api/payment.api";
import { computeBookingFinancials } from "@/lib/financials";
import { ArrowUpDown, Search, X } from "lucide-react";

export type DashboardCardKey =
  | "gross-booking"
  | "cash-received"
  | "waived"
  | "remaining-balance"
  | "refunds"
  | "total-bookings"
  | "upcoming-events"
  | "expenses";

interface DashboardDetailModalProps {
  cardKey: DashboardCardKey | null;
  onClose: () => void;
  initialDateFilter: DateFilterValue;
  dateBasis: "event" | "created";
  todayStr: string;
}

interface DetailRow {
  id: string;
  orderNumber: string;
  customer: string;
  date: string;
  status: string;
  total: number;
  secondaryValue?: number;
}

type SortField = "orderNumber" | "customer" | "date" | "status" | "total";

const CARD_META: Record<
  DashboardCardKey,
  { title: string; numberLabel: string; totalLabel: string; summaryLabel: string }
> = {
  "gross-booking": {
    title: "Gross Bookings",
    numberLabel: "BOOKING #",
    totalLabel: "TOTAL",
    summaryLabel: "Waived",
  },
  "cash-received": {
    title: "Cash Received",
    numberLabel: "RECEIPT #",
    totalLabel: "AMOUNT",
    summaryLabel: "Cash Total",
  },
  waived: {
    title: "Waived / Discounts",
    numberLabel: "BOOKING #",
    totalLabel: "WAIVED",
    summaryLabel: "Discounts",
  },
  "remaining-balance": {
    title: "Remaining Balance",
    numberLabel: "BOOKING #",
    totalLabel: "BALANCE DUE",
    summaryLabel: "Pending Due",
  },
  refunds: {
    title: "Refunds Issued",
    numberLabel: "REFUND #",
    totalLabel: "AMOUNT",
    summaryLabel: "Total Refunded",
  },
  "total-bookings": {
    title: "Total Bookings",
    numberLabel: "BOOKING #",
    totalLabel: "TOTAL",
    summaryLabel: "Total Value",
  },
  "upcoming-events": {
    title: "Upcoming Events",
    numberLabel: "BOOKING #",
    totalLabel: "TOTAL",
    summaryLabel: "Total Value",
  },
  expenses: {
    title: "Expenses",
    numberLabel: "EXPENSE #",
    totalLabel: "AMOUNT",
    summaryLabel: "Total Expenses",
  },
};

const formatDisplayDate = (raw?: string | null): string => {
  if (!raw) return "—";
  try {
    const clean = raw.length > 10 ? raw : raw;
    const parsed = parseISO(clean);
    if (isValid(parsed)) {
      return format(parsed, "MM/dd/yyyy");
    }
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      return format(d, "MM/dd/yyyy");
    }
  } catch {
    // fallback
  }
  return raw;
};

export function DashboardDetailModal({
  cardKey,
  onClose,
  initialDateFilter,
  dateBasis,
  todayStr,
}: DashboardDetailModalProps) {
  if (!cardKey) return null;
  return (
    <DashboardDetailModalContent
      key={cardKey}
      cardKey={cardKey}
      onClose={onClose}
      initialDateFilter={initialDateFilter}
      dateBasis={dateBasis}
      todayStr={todayStr}
    />
  );
}

function DashboardDetailModalContent({
  cardKey,
  onClose,
  initialDateFilter,
  dateBasis,
  todayStr,
}: {
  cardKey: DashboardCardKey;
  onClose: () => void;
  initialDateFilter: DateFilterValue;
  dateBasis: "event" | "created";
  todayStr: string;
}) {
  const [modalDateFilter, setModalDateFilter] = useState<DateFilterValue>(initialDateFilter);
  const [search, setSearch] = useState("");
  const [sortField, setSortField] = useState<SortField>("date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("desc");

  const hasModalDateFilter = Boolean(modalDateFilter.startDate || modalDateFilter.endDate);
  const isBookingCard =
    cardKey === "gross-booking" ||
    cardKey === "remaining-balance" ||
    cardKey === "total-bookings" ||
    cardKey === "upcoming-events";
  const isPaymentOrWaiverCard = cardKey === "cash-received" || cardKey === "waived";
  const isRefundCard = cardKey === "refunds";

  const bookingsQuery = useQuery({
    queryKey: [
      "dashboard-modal-bookings",
      cardKey,
      dateBasis,
      modalDateFilter.startDate || null,
      modalDateFilter.endDate || null,
      todayStr,
    ],
    queryFn: async () => {
      const params: NonNullable<Parameters<typeof bookingApi.getAll>[0]> = { limit: 100 };
      if (cardKey === "upcoming-events") {
        params.startDate = modalDateFilter.startDate || todayStr;
        if (modalDateFilter.endDate) params.endDate = modalDateFilter.endDate;
      } else if (hasModalDateFilter) {
        if (dateBasis === "created") {
          if (modalDateFilter.startDate) params.createdStartDate = modalDateFilter.startDate;
          if (modalDateFilter.endDate) params.createdEndDate = modalDateFilter.endDate;
        } else {
          if (modalDateFilter.startDate) params.startDate = modalDateFilter.startDate;
          if (modalDateFilter.endDate) params.endDate = modalDateFilter.endDate;
        }
      }
      const res = await bookingApi.getAll(params);
      return (res as { bookings: Booking[] }).bookings || [];
    },
    enabled: Boolean(cardKey && isBookingCard && hasModalDateFilter),
    retry: false,
  });

  const paymentsQuery = useQuery({
    queryKey: [
      "dashboard-modal-payments",
      cardKey,
      modalDateFilter.startDate || null,
      modalDateFilter.endDate || null,
    ],
    queryFn: async () => {
      const res = await paymentApi.getAll({
        startDate: modalDateFilter.startDate,
        endDate: modalDateFilter.endDate,
        limit: 100,
      });
      return res as unknown as { payments: Payment[]; waivers?: WaiverRecord[] };
    },
    enabled: Boolean(cardKey && isPaymentOrWaiverCard && hasModalDateFilter),
    retry: false,
  });

  const refundsQuery = useQuery({
    queryKey: [
      "dashboard-modal-refunds",
      modalDateFilter.startDate || null,
      modalDateFilter.endDate || null,
    ],
    queryFn: async () => {
      const res = await paymentApi.getRefunds({
        startDate: modalDateFilter.startDate,
        endDate: modalDateFilter.endDate,
      });
      return (res as unknown as { refunds: RefundRecord[] }).refunds || [];
    },
    enabled: Boolean(cardKey && isRefundCard && hasModalDateFilter),
    retry: false,
  });

  const rawRows: DetailRow[] = useMemo(() => {
    if (!cardKey || cardKey === "expenses") return [];
    if (!hasModalDateFilter) return [];

    if (isBookingCard) {
      const list = bookingsQuery.data || [];
      return list
        .filter((b) => {
          if (b.status === "BLOCKED") return false;
          if (cardKey === "gross-booking" || cardKey === "upcoming-events") {
            return b.status === "CONFIRMED" || b.status === "HOLD";
          }
          if (cardKey === "remaining-balance") {
            const fin = computeBookingFinancials(b);
            return (b.status === "CONFIRMED" || b.status === "HOLD") && fin.remaining > 0;
          }
          return true;
        })
        .map((b) => {
          const fin = computeBookingFinancials(b);
          const displayAmount =
            cardKey === "remaining-balance" ? fin.remaining : fin.totalBooking;
          return {
            id: b.id,
            orderNumber: b.bookingNumber,
            customer: b.customerName,
            date: b.eventDate,
            status: b.status.toLowerCase(),
            total: displayAmount,
            secondaryValue: fin.waived,
          };
        });
    }

    if (cardKey === "cash-received") {
      const list = paymentsQuery.data?.payments || [];
      return list.map((p) => ({
        id: p.id,
        orderNumber: p.receiptNumber || `REC-${p.id.slice(0, 8).toUpperCase()}`,
        customer: p.booking?.customerName || "Customer",
        date: p.paymentDate || p.createdAt,
        status: (p.method || p.paymentMethod || p.status || "cash").toLowerCase(),
        total: Number(p.amount || 0),
        secondaryValue: Number(p.amount || 0),
      }));
    }

    if (cardKey === "waived") {
      const list = paymentsQuery.data?.waivers || [];
      return list.map((w) => ({
        id: w.id,
        orderNumber: w.bookingNumber,
        customer: w.customerName,
        date: w.waivedAt || w.eventDate,
        status: w.reason || "waived",
        total: Number(w.amount || 0),
        secondaryValue: Number(w.amount || 0),
      }));
    }

    if (cardKey === "refunds") {
      const list = refundsQuery.data || [];
      return list.map((rf) => ({
        id: rf.id,
        orderNumber: rf.refundNumber || `REF-${rf.id.slice(0, 8).toUpperCase()}`,
        customer: rf.customerName || "Customer",
        date: rf.refundDate || rf.createdAt,
        status: (rf.status || "completed").toLowerCase(),
        total: Number(rf.amount || 0),
        secondaryValue: Number(rf.amount || 0),
      }));
    }

    return [];
  }, [cardKey, hasModalDateFilter, isBookingCard, bookingsQuery.data, paymentsQuery.data, refundsQuery.data]);

  const filteredAndSortedRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = q
      ? rawRows.filter((row) =>
          [row.orderNumber, row.customer, row.date, formatDisplayDate(row.date), row.status, String(row.total)]
            .join(" ")
            .toLowerCase()
            .includes(q)
        )
      : rawRows;

    const sorted = [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortField === "total") {
        cmp = a.total - b.total;
      } else {
        cmp = String(a[sortField] || "").localeCompare(String(b[sortField] || ""), undefined, {
          numeric: true,
        });
      }
      return sortDir === "asc" ? cmp : -cmp;
    });

    return sorted;
  }, [rawRows, search, sortField, sortDir]);

  const handleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortField(field);
      setSortDir("asc");
    }
  };

  if (!cardKey) return null;

  const meta = CARD_META[cardKey];
  const isLoading =
    (isBookingCard && bookingsQuery.isLoading) ||
    (isPaymentOrWaiverCard && paymentsQuery.isLoading) ||
    (isRefundCard && refundsQuery.isLoading);
  const queryError =
    (isBookingCard && bookingsQuery.error) ||
    (isPaymentOrWaiverCard && paymentsQuery.error) ||
    (isRefundCard && refundsQuery.error);

  const footerSum =
    cardKey === "gross-booking"
      ? filteredAndSortedRows.reduce((acc, r) => acc + Number(r.secondaryValue || 0), 0)
      : filteredAndSortedRows.reduce((acc, r) => acc + Number(r.total || 0), 0);

  return (
    <Modal isOpen={Boolean(cardKey)} onClose={onClose} maxWidth="max-w-5xl" className="!p-0 overflow-hidden !bg-white">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-[#e5ded4] px-5 py-3.5 bg-[#faf7f2]/70">
        <h2 className="text-base sm:text-lg font-bold text-[#1f2421] tracking-tight">{meta.title}</h2>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded-lg p-1.5 text-[#6c675f] hover:text-[#1f2421] hover:bg-[#ebe3d7]/70 transition cursor-pointer"
        >
          <X className="h-4.5 w-4.5" />
        </button>
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-[#e5ded4]/80 bg-white">
        <div className="flex flex-wrap items-center gap-2">
          <DateRangeFilter
            value={modalDateFilter}
            onChange={setModalDateFilter}
            placeholder="Select date"
            align="left"
          />
          {hasModalDateFilter && (
            <button
              type="button"
              onClick={() => setModalDateFilter({})}
              className="inline-flex items-center gap-1 rounded-lg border border-[#d6cec3] bg-white hover:bg-[#faf7f2] px-3 py-1.5 text-xs font-semibold text-[#1f2421] transition cursor-pointer"
            >
              <X className="h-3.5 w-3.5 text-[#6c675f]" />
              <span>Clear</span>
            </button>
          )}
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7a6f60]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search in this list..."
            className="w-full rounded-xl border border-[#d6cec3] bg-white pl-9 pr-3 py-1.5 text-xs sm:text-sm text-[#1f2421] placeholder:text-[#9c9284] focus:border-[#1e382b] focus:outline-none focus:ring-2 focus:ring-[#1e382b]/15 transition"
          />
        </div>
      </div>

      {/* Table Body */}
      <div className="max-h-[55vh] overflow-auto bg-white">
        <table className="w-full text-left text-xs sm:text-sm border-collapse">
          <thead className="sticky top-0 bg-[#faf7f2] text-[11px] font-bold uppercase tracking-wider text-[#6c675f] border-b border-[#e5ded4] select-none z-10">
            <tr>
              <th className="px-4 py-3 w-12">#</th>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => handleSort("orderNumber")}
                  className="inline-flex items-center gap-1 hover:text-[#1f2421] cursor-pointer uppercase"
                >
                  <span>{meta.numberLabel}</span>
                  <ArrowUpDown className="h-3 w-3 opacity-70" />
                </button>
              </th>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => handleSort("customer")}
                  className="inline-flex items-center gap-1 hover:text-[#1f2421] cursor-pointer uppercase"
                >
                  <span>CUSTOMER</span>
                  <ArrowUpDown className="h-3 w-3 opacity-70" />
                </button>
              </th>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => handleSort("date")}
                  className="inline-flex items-center gap-1 hover:text-[#1f2421] cursor-pointer uppercase"
                >
                  <span>DATE</span>
                  <ArrowUpDown className="h-3 w-3 opacity-70" />
                </button>
              </th>
              <th className="px-4 py-3">
                <button
                  type="button"
                  onClick={() => handleSort("status")}
                  className="inline-flex items-center gap-1 hover:text-[#1f2421] cursor-pointer uppercase"
                >
                  <span>STATUS</span>
                  <ArrowUpDown className="h-3 w-3 opacity-70" />
                </button>
              </th>
              <th className="px-4 py-3 text-right">
                <button
                  type="button"
                  onClick={() => handleSort("total")}
                  className="inline-flex items-center justify-end gap-1 hover:text-[#1f2421] cursor-pointer uppercase"
                >
                  <ArrowUpDown className="h-3 w-3 opacity-70" />
                  <span>{meta.totalLabel}</span>
                </button>
              </th>
            </tr>
          </thead>

          <tbody className="divide-y divide-[#e5ded4]/70">
            {isLoading ? (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center">
                  <div className="inline-flex items-center gap-2 text-xs text-[#6c675f]">
                    <div className="h-5 w-5 animate-spin rounded-full border-2 border-[#1e382b] border-t-transparent" />
                    <span>Loading records...</span>
                  </div>
                </td>
              </tr>
            ) : queryError ? (
              <tr>
                <td colSpan={6} className="px-4 py-10 text-center text-xs text-rose-700 font-medium">
                  {queryError instanceof Error ? queryError.message : "Unable to load records for your role."}
                </td>
              </tr>
            ) : filteredAndSortedRows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-12 text-center text-xs text-[#7a6f60] font-medium">
                  {cardKey === "expenses"
                    ? "No expenses recorded yet."
                    : "No matching records found for the selected filter."}
                </td>
              </tr>
            ) : (
              filteredAndSortedRows.map((row, idx) => (
                <tr key={row.id} className="hover:bg-[#faf7f2]/70 transition-colors">
                  <td className="px-4 py-3 text-[#6c675f] tabular-nums">{idx + 1}</td>
                  <td className="px-4 py-3 font-mono font-semibold text-[#1f2421]">{row.orderNumber}</td>
                  <td className="px-4 py-3 font-medium text-[#1f2421]">{row.customer}</td>
                  <td className="px-4 py-3 text-[#6c675f] tabular-nums">{formatDisplayDate(row.date)}</td>
                  <td className="px-4 py-3 text-[#4a4338] capitalize">{row.status}</td>
                  <td className="px-4 py-3 text-right font-bold text-[#1f2421] tabular-nums">
                    PKR {Number(row.total || 0).toLocaleString()}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* Footer Summary Strip */}
      <div className="flex items-center justify-end gap-5 border-t border-[#e5ded4] bg-[#faf7f2]/80 px-5 py-3 text-xs text-[#6c675f]">
        <span>
          {meta.summaryLabel}{" "}
          <strong className="font-bold text-[#1f2421] tabular-nums">
            PKR {footerSum.toLocaleString()}
          </strong>
        </span>
        <span>
          Records{" "}
          <strong className="font-bold text-[#1f2421] tabular-nums">
            {filteredAndSortedRows.length}
          </strong>
        </span>
      </div>
    </Modal>
  );
}
