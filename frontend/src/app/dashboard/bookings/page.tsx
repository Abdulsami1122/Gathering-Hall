"use client";

import { NumberInput, PhoneInput } from "@/components/ui/numeric-inputs";
import { useState, useMemo, useEffect } from "react";
import { createPortal } from "react-dom";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { bookingApi, Booking } from "@/services/api/booking.api";
import { paymentApi, Payment } from "@/services/api/payment.api";
import { hallApi, ensureOwnerHall, HALL_QUERY_KEYS } from "@/services/api/hall.api";
import { notifyTrialExpired } from "@/lib/trial";
import { Modal } from "@/components/ui/modal";
import { DateRangeFilter, DateFilterValue } from "@/components/ui/date-range-filter";
import { computeBookingFinancials, canCancelBooking, canDeleteBooking } from "@/lib/financials";
import { BOOKING_EVENT_TYPES, formatEventTypeLabel } from "@/lib/event-types";
import { downloadReceiptPdf } from "@/lib/receipt-pdf";
import { getKarachiToday, todayRange, isSingleDay, useKarachiMidnightReset } from "@/lib/karachiDate";
import { useAuth, getSessionHoursLabel } from "@/context/auth-context";
import { PermissionGuard } from "@/components/auth/permission-guard";
import { STAFF_PERMISSIONS } from "@/lib/permissions";
import Link from "next/link";
import {
  Search,
  Plus,
  Eye,
  CheckCircle2,
  Clock,
  Printer,
  AlertCircle,
  X,
  SunMedium,
  Moon,
  CreditCard,
  Banknote,
  Landmark,
  Check,
  ArrowRight,
  Download,
  Receipt,
  RotateCcw,
  Unlock,
  Trash2,
  Building2,
  BadgePercent,
  Edit2,
} from "lucide-react";

export default function OwnerBookingsPage() {
  const queryClient = useQueryClient();
  const { sessionSettings, brandSettings, hasPermission, isReadOnly } = useAuth();
  const canManageBookings = hasPermission(STAFF_PERMISSIONS.MANAGE_BOOKINGS);
  const canManagePayments = hasPermission(STAFF_PERMISSIONS.MANAGE_PAYMENTS);
  const canViewReceipts = hasPermission([
    STAFF_PERMISSIONS.VIEW_PAYMENT_HISTORY,
    STAFF_PERMISSIONS.MANAGE_PAYMENTS,
  ]);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [eventDateFilter, setEventDateFilter] = useState<DateFilterValue>({});
  // Opens on the records added today; older ones are reached through the calendar
  const [createdDateFilter, setCreatedDateFilter] = useState<DateFilterValue>(todayRange);

  useKarachiMidnightReset((newToday, prevToday) => {
    setCreatedDateFilter((current) =>
      isSingleDay(current, prevToday) ? { startDate: newToday, endDate: newToday } : current
    );
  });
  const [page, setPage] = useState(1);

  // Edit Booking States (Phase 3)
  const [editingBooking, setEditingBooking] = useState<Booking | null>(null);
  const [editForm, setEditForm] = useState<{
    status: "HOLD" | "CONFIRMED";
    eventDate: string;
    session: "DAY" | "NIGHT";
    eventType: string;
    totalAmount: number | "";
    customerName: string;
    customerPhone: string;
    customerEmail: string;
    customerAddress: string;
    notes: string;
  }>({
    status: "CONFIRMED",
    eventDate: "",
    session: "DAY",
    eventType: "BARAT",
    totalAmount: "",
    customerName: "",
    customerPhone: "",
    customerEmail: "",
    customerAddress: "",
    notes: "",
  });
  const [confirmFinancialChange, setConfirmFinancialChange] = useState(false);
  const [confirmFullyPaidEdit, setConfirmFullyPaidEdit] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);

  // Cancellation & Refund States (Phase 4)
  const [cancelModalBooking, setCancelModalBooking] = useState<Booking | null>(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelConfirmed, setCancelConfirmed] = useState(false);
  const [cancelRefundMode, setCancelRefundMode] = useState<"NONE" | "PARTIAL" | "FULL">("NONE");
  const [cancelRefundAmount, setCancelRefundAmount] = useState<number | "">("");
  const [cancelRefundMethod, setCancelRefundMethod] = useState("CASH");
  const [cancelRefundDate, setCancelRefundDate] = useState(() => getKarachiToday());
  const [cancelRefundRef, setCancelRefundRef] = useState("");
  const [cancelRefundStatus, setCancelRefundStatus] = useState<"COMPLETED" | "PENDING">("COMPLETED");
  const [cancelError, setCancelError] = useState<string | null>(null);

  const [refundModalBooking, setRefundModalBooking] = useState<Booking | null>(null);
  const [refundForm, setRefundForm] = useState<{
    amount: number | "";
    method: string;
    refundDate: string;
    referenceNumber: string;
    reason: string;
    status: "COMPLETED" | "PENDING";
    notes: string;
  }>({
    amount: "",
    method: "CASH",
    refundDate: getKarachiToday(),
    referenceNumber: "",
    reason: "",
    status: "COMPLETED",
    notes: "",
  });
  const [refundError, setRefundError] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
    }, 250);
    return () => clearTimeout(timer);
  }, [search]);

  // Modals state
  const [selectedBooking, setSelectedBooking] = useState<Booking | null>(null);
  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Installment Payment States (Media 1795765706889_e359621c)
  const [actionMenuBookingId, setActionMenuBookingId] = useState<string | null>(null);
  const [actionMenuCoords, setActionMenuCoords] = useState<{
    booking: Booking;
    top?: number;
    bottom?: number;
    right: number;
    maxHeight: number;
  } | null>(null);
  const [receivePaymentBooking, setReceivePaymentBooking] = useState<Booking | null>(null);
  const [paymentHistoryBooking, setPaymentHistoryBooking] = useState<Booking | null>(null);
  const [receiptPayment, setReceiptPayment] = useState<{
    payment?: any;
    booking: Booking;
  } | null>(null);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [waiveBooking, setWaiveBooking] = useState<Booking | null>(null);
  const [waiveForm, setWaiveForm] = useState<{ amount: number | ""; reason: string }>({
    amount: "",
    reason: "",
  });
  const [waiveError, setWaiveError] = useState<string | null>(null);

  const [installmentForm, setInstallmentForm] = useState<{
    amount: number | "";
    method: "CASH" | "BANK_TRANSFER" | "JAZZCASH" | "EASYPAISA";
    date: string;
    reference: string;
    notes: string;
  }>({
    amount: "",
    method: "CASH",
    date: getKarachiToday(),
    reference: "",
    notes: "",
  });

  const [bookingForm, setBookingForm] = useState<{
    hallId: string;
    customerName: string;
    customerPhone: string;
    customerEmail: string;
    customerAddress: string;
    eventDate: string;
    session: "DAY" | "NIGHT";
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
    session: "DAY" as "DAY" | "NIGHT",
    eventType: "BARAT",
    status: "HOLD" as "HOLD" | "CONFIRMED",
    totalAmount: 150000,
    advanceAmount: 30000,
    notes: "",
  });


  // "View in Bookings" from the calendar passes ?search=, which must look through every date
  useEffect(() => {
    const linked = new URLSearchParams(window.location.search).get("search");
    if (!linked) return;
    setSearch(linked);
    setDebouncedSearch(linked);
    setCreatedDateFilter({});
  }, []);

  // Close action menus when clicking outside, pressing Escape, or scrolling
  useEffect(() => {
    const closeMenu = () => {
      setActionMenuBookingId(null);
      setActionMenuCoords(null);
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeMenu();
    };
    window.addEventListener("click", closeMenu);
    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("scroll", closeMenu, true);
    return () => {
      window.removeEventListener("click", closeMenu);
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("scroll", closeMenu, true);
    };
  }, []);

  // Fetch Owner's Bookings
  const { data, isLoading, isFetching } = useQuery({
    queryKey: [
      "owner-bookings",
      debouncedSearch,
      statusFilter,
      eventDateFilter.startDate || null,
      eventDateFilter.endDate || null,
      createdDateFilter.startDate || null,
      createdDateFilter.endDate || null,
      page,
    ],
    queryFn: async () => {
      const res = await bookingApi.getAll({
        search: debouncedSearch || undefined,
        status: statusFilter === "ALL" ? undefined : statusFilter,
        startDate: eventDateFilter.startDate || undefined,
        endDate: eventDateFilter.endDate || undefined,
        createdStartDate: createdDateFilter.startDate || undefined,
        createdEndDate: createdDateFilter.endDate || undefined,
        page,
        limit: 15,
      });
      return res as { bookings: Booking[]; pagination: { total: number; page: number; totalPages: number } };
    },
    placeholderData: (previousData) => previousData,
    enabled: canManageBookings,
  });

  // Fetch owner's single hall from backend
  const { data: hallsData } = useQuery({
    queryKey: ["owner-halls-dropdown"],
    queryFn: async () => {
      const res = await hallApi.getAll();
      const halls = (res as any)?.halls || [];
      return halls as any[];
    },
    enabled: canManageBookings,
  });

  // Single hall identity
  const singleHall = hallsData?.[0] || null;
  const hallDisplayName = brandSettings.hallName || singleHall?.name || "My Hall";

  const emptyText = isSingleDay(createdDateFilter, getKarachiToday())
    ? "No bookings added today. Pick a date in the calendar to see older records."
    : "No bookings found matching your search.";

  // Instant client-side search filter (complements debounced backend search)
  const displayedBookings = useMemo(() => {
    const list = data?.bookings || [];
    const q = search.trim().toLowerCase();
    if (!q) return list;

    return list.filter((b) => {
      const isNight = b.session === "NIGHT" || b.notes?.includes("[SESSION:NIGHT]");
      const sessionLabel = isNight ? "night" : "day";
      const fin = computeBookingFinancials(b);
      const haystack = [
        b.bookingNumber,
        b.customerName,
        b.customerPhone,
        b.hall?.name || hallDisplayName,
        b.eventDate,
        b.eventType,
        formatEventTypeLabel(b.eventType),
        b.status,
        sessionLabel,
        fin.paymentStatus,
        b.notes || "",
      ]
        .join(" ")
        .toLowerCase();

      return haystack.includes(q);
    });
  }, [data?.bookings, search, hallDisplayName]);

  // Keep single hall ID in sync with booking form
  useEffect(() => {
    if (singleHall?.id) {
      setBookingForm((prev) => ({ ...prev, hallId: singleHall.id }));
    }
  }, [singleHall]);

  // Invalidate all related financial & booking queries
  const invalidateAllBookingData = () => {
    queryClient.invalidateQueries({ queryKey: ["owner-bookings"] });
    queryClient.invalidateQueries({ queryKey: ["owner-payments"] });
    queryClient.invalidateQueries({ queryKey: ["owner-overview"] });
    queryClient.invalidateQueries({ queryKey: ["hall-availability"] });
    queryClient.invalidateQueries({ queryKey: ["owner-customers"] });
    queryClient.invalidateQueries({ queryKey: ["customer-ledger"] });
    queryClient.invalidateQueries({ queryKey: ["owner-hall-income-breakdown"] });
    queryClient.invalidateQueries({ queryKey: ["owner-recycle-bin"] });
  };

  // Mutations
  const createMutation = useMutation({
    mutationFn: (formData: any) => bookingApi.create(formData),
    onSuccess: () => {
      invalidateAllBookingData();
      setCreateModalOpen(false);
      setFormError(null);
    },
    onError: (err: any) => {
      setFormError(err.message || "Failed to create booking.");
    },
  });

  const confirmMutation = useMutation({
    mutationFn: ({ id, advanceAmount }: { id: string; advanceAmount: number }) =>
      bookingApi.confirm(id, { advanceAmount }),
    onSuccess: () => {
      invalidateAllBookingData();
      setSelectedBooking(null);
    },
  });

  const updateBookingMutation = useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: Parameters<typeof bookingApi.update>[1] }) =>
      bookingApi.update(id, payload),
    onSuccess: () => {
      invalidateAllBookingData();
      setEditingBooking(null);
      setEditError(null);
      setSelectedBooking(null);
    },
    onError: (err: any) => {
      setEditError(err?.response?.data?.message || err?.message || "Failed to update booking.");
    },
  });

  /** "Download Receipt": builds the PDF and downloads it immediately (no print window). */
  const handleDownloadReceipt = async (b: Booking) => {
    try {
      const fin = computeBookingFinancials(b);
      await downloadReceiptPdf({
        hallName: b.hall?.name || hallDisplayName,
        hallCity: b.hall?.city,
        bookingNumber: b.bookingNumber,
        customerName: b.customerName,
        customerPhone: b.customerPhone,
        eventDate: b.eventDate,
        session: b.session === "NIGHT" || b.notes?.includes("[SESSION:NIGHT]") ? "NIGHT" : "DAY",
        totalAmount: fin.totalBooking,
        receivedToDate: fin.paid,
        waivedAmount: fin.waived,
        waiveReason: b.waiveReason,
        remaining: fin.remaining,
      });
    } catch (err: any) {
      window.alert(err?.message || "Could not create the receipt PDF. Please try again.");
    }
  };

  const handleOpenEditBooking = (b: Booking) => {
    if (isReadOnly) {
      notifyTrialExpired();
      return;
    }
    const isNight = b.session === "NIGHT" || b.notes?.includes("[SESSION:NIGHT]");
    const cleanNotes = (b.notes || "").replace(/\[SESSION:[^\]]+\]\s*/g, "").trim();
    setEditingBooking(b);
    setEditForm({
      status: b.status === "HOLD" ? "HOLD" : "CONFIRMED",
      eventDate: b.eventDate,
      session: isNight ? "NIGHT" : "DAY",
      eventType: b.eventType || "BARAT",
      totalAmount: Number(b.totalAmount || 0),
      customerName: b.customerName || "",
      customerPhone: b.customerPhone || "",
      customerEmail: b.customer?.email || "",
      customerAddress: b.customer?.address || "",
      notes: cleanNotes,
    });
    setConfirmFinancialChange(false);
    setConfirmFullyPaidEdit(false);
    setEditError(null);
  };

  const handleEditBookingSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingBooking) return;
    setEditError(null);

    const fin = computeBookingFinancials(editingBooking);
    const oldTotal = fin.totalBooking;
    const newTotal = Number(editForm.totalAmount) || 0;
    const isFullyPaid = fin.remaining <= 0 && oldTotal > 0;
    const financialChanged = newTotal !== oldTotal;

    if (newTotal <= 0) {
      setEditError("Total booking amount must be greater than zero.");
      return;
    }
    const minAllowed = fin.paid + fin.waived;
    if (newTotal < minAllowed) {
      setEditError(
        `Total amount cannot be less than already received payments + waived amount (PKR ${minAllowed.toLocaleString()}).`
      );
      return;
    }
    if (isFullyPaid && !confirmFullyPaidEdit) {
      setEditError("Please check the confirmation box before editing a fully paid/settled booking.");
      return;
    }
    if (financialChanged && !confirmFinancialChange) {
      setEditError("Please confirm the financial amount change before saving.");
      return;
    }

    updateBookingMutation.mutate({
      id: editingBooking.id,
      payload: {
        status: editForm.status,
        eventDate: editForm.eventDate,
        session: editForm.session,
        eventType: editForm.eventType,
        totalAmount: newTotal,
        customerName: editForm.customerName.trim(),
        customerPhone: editForm.customerPhone.trim(),
        customerEmail: editForm.customerEmail.trim() || null,
        customerAddress: editForm.customerAddress.trim() || null,
        notes: editForm.notes.trim() || null,
        confirmFinancialChange,
        confirmFullyPaidEdit,
      },
    });
  };

  const cancelMutation = useMutation({
    mutationFn: ({
      id,
      payload,
    }: {
      id: string;
      payload: Parameters<typeof bookingApi.cancel>[1];
    }) => bookingApi.cancel(id, payload),
    onSuccess: () => {
      invalidateAllBookingData();
      setCancelModalBooking(null);
      setSelectedBooking(null);
      setCancelError(null);
    },
    onError: (err: any) => {
      setCancelError(err?.response?.data?.message || err?.message || "Failed to cancel booking.");
    },
  });

  const createRefundMutation = useMutation({
    mutationFn: (payload: Parameters<typeof paymentApi.createRefund>[0]) =>
      paymentApi.createRefund(payload),
    onSuccess: async () => {
      invalidateAllBookingData();
      setRefundError(null);
      if (refundModalBooking) {
        try {
          const fresh = await bookingApi.getById(refundModalBooking.id);
          if (fresh?.booking) setRefundModalBooking(fresh.booking);
        } catch {}
      }
      setRefundForm((prev) => ({ ...prev, amount: "", referenceNumber: "", notes: "" }));
    },
    onError: (err: any) => {
      setRefundError(err?.response?.data?.message || err?.message || "Failed to record refund.");
    },
  });

  const completeRefundMutation = useMutation({
    mutationFn: ({ refundId }: { refundId: string }) =>
      paymentApi.completeRefund(refundId, { refundDate: getKarachiToday() }),
    onSuccess: async () => {
      invalidateAllBookingData();
      setRefundError(null);
      if (refundModalBooking) {
        try {
          const fresh = await bookingApi.getById(refundModalBooking.id);
          if (fresh?.booking) setRefundModalBooking(fresh.booking);
        } catch {}
      }
    },
    onError: (err: any) => {
      setRefundError(err?.response?.data?.message || err?.message || "Failed to complete refund.");
    },
  });

  const handleOpenCancelModal = (b: Booking) => {
    if (isReadOnly) {
      notifyTrialExpired();
      return;
    }
    setCancelModalBooking(b);
    setCancelReason("");
    setCancelConfirmed(false);
    setCancelRefundMode("NONE");
    setCancelRefundAmount("");
    setCancelRefundMethod("CASH");
    setCancelRefundDate(getKarachiToday());
    setCancelRefundRef("");
    setCancelRefundStatus("COMPLETED");
    setCancelError(null);
  };

  const handleCancelSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cancelModalBooking) return;
    setCancelError(null);

    const reason = cancelReason.trim();
    if (reason.length < 2) {
      setCancelError("Please enter a valid cancellation reason.");
      return;
    }
    if (!cancelConfirmed) {
      setCancelError("Please confirm booking cancellation using the checkbox below.");
      return;
    }

    const fin = computeBookingFinancials(cancelModalBooking);
    const refundable = fin.refundableBalance;
    let refundPayload:
      | {
          amount: number;
          method: string;
          refundDate?: string | null;
          referenceNumber?: string | null;
          status?: "PENDING" | "COMPLETED";
        }
      | undefined;

    if (cancelRefundMode !== "NONE") {
      const amt = cancelRefundMode === "FULL" ? refundable : Number(cancelRefundAmount) || 0;
      if (amt <= 0) {
        setCancelError("Refund amount must be greater than zero.");
        return;
      }
      if (amt > refundable) {
        setCancelError(
          `Refund rejected: Amount PKR ${amt.toLocaleString()} exceeds available refundable balance of PKR ${refundable.toLocaleString()}.`
        );
        return;
      }
      refundPayload = {
        amount: amt,
        method: cancelRefundMethod,
        refundDate: cancelRefundDate || getKarachiToday(),
        referenceNumber: cancelRefundRef.trim() || null,
        status: cancelRefundStatus,
      };
    }

    cancelMutation.mutate({
      id: cancelModalBooking.id,
      payload: {
        reason,
        confirmed: true,
        ...(refundPayload ? { refund: refundPayload } : {}),
      },
    });
  };

  const handleOpenRefundModal = (b: Booking) => {
    if (isReadOnly) {
      notifyTrialExpired();
      return;
    }
    const fin = computeBookingFinancials(b);
    setRefundModalBooking(b);
    setRefundError(null);
    setRefundForm({
      amount: fin.refundableBalance > 0 ? fin.refundableBalance : "",
      method: "CASH",
      refundDate: getKarachiToday(),
      referenceNumber: "",
      reason: b.cancellationReason || "Customer Refund",
      status: "COMPLETED",
      notes: "",
    });
  };

  const handleCreateRefundSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!refundModalBooking) return;
    setRefundError(null);

    const fin = computeBookingFinancials(refundModalBooking);
    const amt = Number(refundForm.amount) || 0;
    if (amt <= 0) {
      setRefundError("Refund amount must be greater than zero.");
      return;
    }
    if (amt > fin.refundableBalance) {
      setRefundError(
        `Refund rejected: Amount PKR ${amt.toLocaleString()} exceeds available refundable balance of PKR ${fin.refundableBalance.toLocaleString()}.`
      );
      return;
    }
    if (!refundForm.reason.trim() || refundForm.reason.trim().length < 2) {
      setRefundError("Please enter a valid refund reason.");
      return;
    }

    createRefundMutation.mutate({
      bookingId: refundModalBooking.id,
      amount: amt,
      method: refundForm.method,
      refundDate: refundForm.refundDate || getKarachiToday(),
      referenceNumber: refundForm.referenceNumber.trim() || null,
      reason: refundForm.reason.trim(),
      status: refundForm.status,
      notes: refundForm.notes.trim() || null,
    });
  };

  const unblockMutation = useMutation({
    mutationFn: (id: string) => bookingApi.unblockDate(id),
    onSuccess: () => {
      invalidateAllBookingData();
      queryClient.invalidateQueries({ queryKey: ["hall-availability"] });
    },
    onError: (err: any) => {
      alert(err?.response?.data?.message || err?.message || "Failed to reopen date.");
    },
  });

  const handleUnblock = (b: Booking | any) => {
    if (isReadOnly) {
      notifyTrialExpired();
      return;
    }
    const targetId = (b as any).blockedDateId || b.id;
    if (confirm(`Are you sure you want to reopen and unblock this date (${b.eventDate})? It will become open and available for reservations again.`)) {
      unblockMutation.mutate(targetId);
      if (selectedBooking?.id === b.id) {
        setSelectedBooking(null);
      }
    }
  };

  const moveToRecycleBinMutation = useMutation({
    mutationFn: (id: string) => bookingApi.moveToRecycleBin(id),
    onSuccess: () => {
      invalidateAllBookingData();
      if (selectedBooking) setSelectedBooking(null);
      alert("Booking moved to Recycle Bin. You can view or restore it anytime from Settings > Recycle Bin.");
    },
    onError: (err: any) => {
      alert(err?.response?.data?.message || err?.message || "Failed to delete booking.");
    },
  });

  const handleDeleteBooking = (b: Booking) => {
    if (isReadOnly) {
      notifyTrialExpired();
      return;
    }
    if (
      confirm(
        `Are you sure you want to delete reservation #${b.bookingNumber} for ${b.customerName}?\n\nIt will be moved to the Recycle Bin and removed from the Availability Calendar and reports, including any money recorded on it.`
      )
    ) {
      moveToRecycleBinMutation.mutate(b.id);
    }
  };

  // Add Installment Payment Mutation
  const addInstallmentMutation = useMutation({
    mutationFn: (formData: {
      bookingId: string;
      amount: number;
      paymentMethod: "CASH" | "BANK_TRANSFER" | "JAZZCASH" | "EASYPAISA";
      paymentDate: string;
      transactionReference?: string;
      notes?: string;
    }) => paymentApi.addPayment(formData),
    onSuccess: (res: any) => {
      invalidateAllBookingData();
      const currentBooking = receivePaymentBooking;
      setReceivePaymentBooking(null);
      setPaymentError(null);

      // Open printable receipt immediately for convenient downloading/printing
      if (currentBooking) {
        setReceiptPayment({
          payment: res?.payment,
          booking: {
            ...currentBooking,
            advanceAmount: Number(currentBooking.advanceAmount || 0) + (Number(installmentForm.amount) || 0),
            remainingAmount: Math.max(0, Number(currentBooking.remainingAmount || 0) - (Number(installmentForm.amount) || 0)),
          },
        });
      }
    },
    onError: (err: any) => {
      setPaymentError(err.message || "Failed to record payment.");
    },
  });

  const waiveMutation = useMutation({
    mutationFn: (payload: { bookingId: string; amount?: number; reason: string }) =>
      paymentApi.waiveRemaining(payload),
    onSuccess: () => {
      invalidateAllBookingData();
      setWaiveBooking(null);
      setWaiveError(null);
      if (selectedBooking) setSelectedBooking(null);
      if (paymentHistoryBooking) setPaymentHistoryBooking(null);
      alert("Remaining balance waived! Booking is marked as Fully Settled (waived amount kept separate from received payments).");
    },
    onError: (err: any) => {
      setWaiveError(err?.response?.data?.message || err?.message || "Failed to waive remaining balance.");
    },
  });

  const handleOpenWaive = (booking: Booking) => {
    if (isReadOnly) {
      notifyTrialExpired();
      return;
    }
    setWaiveBooking(booking);
    setWaiveError(null);
    setWaiveForm({
      amount: Number(booking.remainingAmount || 0),
      reason: "",
    });
  };

  const handleWaiveSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!waiveBooking) return;

    const rem = Number(waiveBooking.remainingAmount || 0);
    const amt = Number(waiveForm.amount) || 0;
    const reason = waiveForm.reason.trim();

    if (!reason || reason.length < 2) {
      setWaiveError("Please enter a valid reason (e.g., Customer Discount).");
      return;
    }
    if (amt <= 0) {
      setWaiveError("Waive amount must be greater than zero.");
      return;
    }
    if (amt > rem) {
      setWaiveError(`Cannot waive PKR ${amt.toLocaleString()} because remaining balance is PKR ${rem.toLocaleString()}.`);
      return;
    }

    setWaiveError(null);
    waiveMutation.mutate({
      bookingId: waiveBooking.id,
      amount: amt,
      reason,
    });
  };

  const handleCreateSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    let targetHallId = bookingForm.hallId || singleHall?.id || "";
    if (!targetHallId) {
      // First booking of a new owner: create their hall automatically
      try {
        targetHallId = await ensureOwnerHall(hallDisplayName);
        HALL_QUERY_KEYS.forEach((k) => queryClient.invalidateQueries({ queryKey: [k] }));
      } catch (err: any) {
        setFormError(err?.message || "Could not set up your hall. Please try again.");
        return;
      }
    }

    createMutation.mutate({
      ...bookingForm,
      hallId: targetHallId,
      totalAmount: Number(bookingForm.totalAmount) || 0,
      advanceAmount: Number(bookingForm.advanceAmount) || 0,
    });
  };

  const handleOpenReceivePayment = (booking: Booking) => {
    if (isReadOnly) {
      notifyTrialExpired();
      return;
    }
    setReceivePaymentBooking(booking);
    setPaymentError(null);
    // Suggest remaining balance or 50,000 as default
    const rem = Number(booking.remainingAmount || 0);
    const suggested = rem > 0 ? Math.min(rem, 50000) : 0;
    setInstallmentForm({
      amount: suggested > 0 ? suggested : "",
      method: "CASH",
      date: getKarachiToday(),
      reference: "",
      notes: "",
    });
  };

  const handleInstallmentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!receivePaymentBooking) return;

    const amt = Number(installmentForm.amount) || 0;
    if (amt <= 0) {
      setPaymentError("Please enter a valid installment payment amount.");
      return;
    }

    const rem = Number(receivePaymentBooking.remainingAmount || 0);
    if (amt > rem) {
      setPaymentError(`Overpayment: Amount cannot exceed remaining balance of PKR ${rem.toLocaleString()}`);
      return;
    }

    setPaymentError(null);
    addInstallmentMutation.mutate({
      bookingId: receivePaymentBooking.id,
      amount: amt,
      paymentMethod: installmentForm.method,
      paymentDate: installmentForm.date,
      transactionReference: installmentForm.reference.trim() || undefined,
      notes: installmentForm.notes.trim() || undefined,
    });
  };

  const handlePrint = () => {
    window.print();
  };

  if (!canManageBookings) {
    return (
      <PermissionGuard required={STAFF_PERMISSIONS.MANAGE_BOOKINGS} title="Bookings Access Restricted">
        {null}
      </PermissionGuard>
    );
  }

  return (
    <div className="space-y-5 select-none font-sans">
      {/* ============================================================== */}
      {/* 1. TOP TITLE HEADER (Matches media_1795762356947_a332a993)   */}
      {/* ============================================================== */}
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl text-[#1f2421] font-normal tracking-tight">
            Bookings & Reservations
          </h1>
          <p className="text-xs text-[#7a6f60] font-normal mt-0.5">
            Manage hall bookings, independent Day/Night sessions, token holds, and advance payments
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex sm:items-center gap-2 w-full sm:w-auto shrink-0">
          <Link
            href="/dashboard/settings?tab=recycle-bin"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#d6cec3] bg-white hover:bg-[#faf7f2] px-3 py-2 text-xs sm:text-sm font-semibold text-[#1f2421] transition shadow-2xs cursor-pointer whitespace-nowrap"
            title="View deleted bookings in Recycle Bin"
          >
            <Trash2 className="h-4 w-4 text-[#7a6f60] shrink-0" />
            <span>Recycle Bin</span>
          </Link>

          <button
            onClick={() => {
              if (isReadOnly) return notifyTrialExpired();
              setFormError(null);
              setCreateModalOpen(true);
            }}
            title={isReadOnly ? "Disabled: your free trial has expired" : undefined}
            className={`inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-3.5 sm:px-4 py-2 text-xs sm:text-sm font-semibold text-white transition shadow-xs active:scale-[0.98] cursor-pointer whitespace-nowrap ${isReadOnly ? "opacity-50" : ""}`}
          >
            <Plus className="h-4 w-4 shrink-0" />
            <span>Create Booking</span>
          </button>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 2. SEARCH & FILTER ROW (Directly on cream canvas)              */}
      {/* ============================================================== */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-2.5 pt-1">
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          {/* Search Input */}
          <div className="relative w-full sm:w-72 md:w-80">
            <Search className="absolute left-3 top-2.5 h-3.5 w-3.5 text-[#7a7368] pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search by customer, phone, booking #, hall, or date..."
              aria-label="Search bookings"
              className="w-full select-text rounded-lg border border-[#d6cec3] bg-white/80 py-2 pl-9 pr-8 text-xs text-[#1f2421] placeholder-[#7a7368] focus:border-[#1e382b] focus:bg-white focus:ring-1 focus:ring-[#1e382b]/30 focus:outline-none transition"
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setDebouncedSearch("");
                  setPage(1);
                }}
                aria-label="Clear search"
                title="Clear search"
                className="absolute right-2.5 top-2 text-[#7a7368] hover:text-[#1f2421] p-0.5 rounded cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
          {isFetching && search.trim().length > 0 && (
            <span className="text-[11px] font-medium text-[#7a6f60]">Searching...</span>
          )}

          {/* Separate Event Date & Booking Created Date Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <DateRangeFilter
              value={eventDateFilter}
              onChange={(next) => {
                setEventDateFilter(next);
                // An event date search must not be narrowed to today's entries
                setCreatedDateFilter((current) => {
                  const today = getKarachiToday();
                  if (next.startDate || next.endDate) return isSingleDay(current, today) ? {} : current;
                  return current.startDate || current.endDate ? current : todayRange();
                });
                setPage(1);
              }}
              placeholder="Event Date"
              align="left"
            />
            <DateRangeFilter
              value={createdDateFilter}
              onChange={(next) => {
                setCreatedDateFilter(next);
                setPage(1);
              }}
              placeholder="Created Date"
              align="left"
            />
          </div>
        </div>

        {/* Filter Tabs / Pills */}
        <div className="flex items-center gap-1 overflow-x-auto pb-0.5 xl:pb-0 [scrollbar-width:none] shrink-0">
          {["ALL", "CONFIRMED", "HOLD", "CANCELLED", "BLOCKED"].map((st) => (
            <button
              key={st}
              onClick={() => {
                setStatusFilter(st);
                setPage(1);
              }}
              className={`rounded-md px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-bold whitespace-nowrap transition cursor-pointer ${
                statusFilter === st
                  ? "bg-[#1e382b] text-white shadow-2xs"
                  : "text-[#7a6f60] hover:text-[#1f2421] hover:bg-[#ebe3d7]/50"
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* ============================================================== */}
      {/* 3. BOOKINGS TABLE CARD                                         */}
      {/* ============================================================== */}
      <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] overflow-hidden shadow-2xs">
        {/* Mobile & Tablet Cards View (< lg) */}
        <div className="lg:hidden grid grid-cols-1 md:grid-cols-2 gap-3 p-3 sm:p-4 bg-[#f5f0e8]/40">
          {isLoading ? (
            <div className="col-span-full py-12 flex justify-center">
              <div className="h-7 w-7 animate-spin rounded-full border-3 border-[#1e382b] border-t-transparent" />
            </div>
          ) : displayedBookings.length > 0 ? (
            displayedBookings.map((b) => {
              const isNight = b.session === "NIGHT" || b.notes?.includes("[SESSION:NIGHT]");
              const fin = computeBookingFinancials(b);
              const tot = fin.totalBooking;
              const adv = fin.paid;
              const waived = fin.waived;
              const rem = fin.remaining;
              const paymentStatus = fin.paymentStatus;
              const isSettledOrPaid = paymentStatus === "Fully Paid" || paymentStatus === "Fully Settled";

              return (
                <div key={b.id} className="rounded-xl border border-[#e5ded4] bg-[#faf7f2] p-3.5 sm:p-4 space-y-3 shadow-2xs flex flex-col justify-between">
                  <div className="flex flex-wrap items-center justify-between gap-1.5">
                    <span className="font-mono font-bold text-xs text-[#1f2421] truncate">
                      {b.bookingNumber}
                    </span>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {/* Standardized Payment Status Pill */}
                      {b.status === "BLOCKED" ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-[10px] font-semibold text-slate-700">
                          <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
                          Blocked
                        </span>
                      ) : paymentStatus === "Fully Paid" ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#cce5d6] bg-[#eaf5ef] px-2.5 py-0.5 text-[10px] font-semibold text-[#1e382b]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#1b5e20]" />
                          Fully Paid
                        </span>
                      ) : paymentStatus === "Fully Settled" ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[10px] font-semibold text-amber-900">
                          <span className="h-1.5 w-1.5 rounded-full bg-amber-600" />
                          Fully Settled
                        </span>
                      ) : paymentStatus === "Partially Paid" ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#f4dfb6] bg-[#fef8ed] px-2.5 py-0.5 text-[10px] font-semibold text-[#8a5d12]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#c28e36]" />
                          Partially Paid
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-[#fad0d0] bg-[#fdf2f2] px-2.5 py-0.5 text-[10px] font-semibold text-[#991b1b]">
                          <span className="h-1.5 w-1.5 rounded-full bg-[#dc2626]" />
                          Unpaid
                        </span>
                      )}

                      <span className="inline-flex items-center gap-1.5 text-xs font-semibold">
                        {b.status === "CONFIRMED" ? (
                          <>
                            <span className="w-2 h-2 rounded-full bg-emerald-600 inline-block" />
                            <span className="text-[#1f2421]">CONFIRMED</span>
                          </>
                        ) : b.status === "HOLD" ? (
                          <>
                            <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />
                            <span className="text-amber-700">HOLD</span>
                          </>
                        ) : b.status === "BLOCKED" ? (
                          <>
                            <span className="w-2 h-2 rounded-full bg-gray-900 inline-block" />
                            <span className="text-gray-900">BLOCKED</span>
                          </>
                        ) : (
                          <>
                            <span className="w-2 h-2 rounded-full border border-[#7a6f60] inline-block" />
                            <span className="text-[#7a6f60]">CANCELLED</span>
                          </>
                        )}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h4 className="font-semibold text-xs text-[#1f2421]">{b.customerName}</h4>
                      <p className="text-[11px] text-[#7a6f60] font-mono">{b.customerPhone}</p>
                      <p className="text-xs font-medium text-[#1f2421] mt-0.5">{b.hall?.name || hallDisplayName}</p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-mono text-[#1f2421]">{b.eventDate}</p>
                      <div className="mt-1 text-xs text-[#1f2421] font-medium">
                        {isNight ? "☾ Night" : "☼ Day"}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-xl bg-white/60 p-2 text-center text-xs border border-[#e5ded4]">
                    <div>
                      <span className="text-[10px] text-[#7a6f60] font-medium">Total Booking</span>
                      <p className="font-semibold text-[#1f2421] text-xs mt-0.5">
                        {b.status === "BLOCKED" ? "—" : `PKR ${tot.toLocaleString()}`}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#7a6f60] font-medium">Total Paid</span>
                      <p className="font-semibold text-emerald-800 text-xs mt-0.5">
                        {b.status === "BLOCKED" ? "—" : `PKR ${adv.toLocaleString()}`}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#7a6f60] font-medium">Waived Amount</span>
                      <p className="font-semibold text-amber-800 text-xs mt-0.5">
                        {b.status === "BLOCKED" ? "—" : `PKR ${waived.toLocaleString()}`}
                      </p>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#7a6f60] font-medium">Remaining</span>
                      <p className="font-semibold text-[#c28e36] text-xs mt-0.5">
                        {b.status === "BLOCKED" ? "—" : `PKR ${rem.toLocaleString()}`}
                      </p>
                    </div>
                  </div>

                  {/* Actions Bar for Mobile */}
                  {b.status === "BLOCKED" ? (
                    <div className="flex items-center justify-end pt-1.5 border-t border-[#e5ded4]/60">
                      <button
                        type="button"
                        onClick={() => handleUnblock(b)}
                        disabled={unblockMutation.isPending}
                        className="inline-flex items-center justify-center gap-1 py-1.5 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-[11px] font-semibold text-white transition cursor-pointer shadow-2xs active:scale-95 disabled:opacity-60"
                      >
                        <Unlock className="h-3 w-3" />
                        <span>Reopen</span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#e5ded4]/60">
                      {canManagePayments && (
                        <button
                          onClick={() => handleOpenReceivePayment(b)}
                          disabled={isSettledOrPaid || b.status === "CANCELLED"}
                          className="flex-1 inline-flex items-center justify-center gap-1.5 py-1.5 px-3 rounded-lg bg-[#eaf5ef] hover:bg-[#d6ede0] text-xs font-semibold text-[#1e382b] transition cursor-pointer disabled:opacity-40"
                        >
                          <CreditCard className="h-3.5 w-3.5" />
                          <span>{isSettledOrPaid ? paymentStatus : "Receive Pay"}</span>
                        </button>
                      )}

                      {canManagePayments && rem > 0 && b.status !== "CANCELLED" && (
                        <button
                          type="button"
                          onClick={() => handleOpenWaive(b)}
                          className="inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-xs font-semibold text-amber-800 transition cursor-pointer"
                          title="Waive remaining balance"
                        >
                          <BadgePercent className="h-3.5 w-3.5" />
                          <span>Waive</span>
                        </button>
                      )}

                      {canViewReceipts && (
                        <button
                          onClick={() => setPaymentHistoryBooking(b)}
                          className="inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg border border-[#d6cec3] bg-white hover:bg-[#ebe3d7] text-xs font-semibold text-[#1f2421] transition cursor-pointer"
                        >
                          <Clock className="h-3.5 w-3.5 text-[#7a6f60]" />
                          <span>History</span>
                        </button>
                      )}

                      <button
                        onClick={() => setSelectedBooking(b)}
                        className="inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg border border-[#d6cec3] bg-white hover:bg-[#ebe3d7] text-xs font-semibold text-[#1f2421] transition cursor-pointer"
                      >
                        <Eye className="h-3.5 w-3.5 text-[#7a6f60]" />
                        <span>Details</span>
                      </button>

                      {b.status !== "CANCELLED" && (
                        <button
                          type="button"
                          onClick={() => handleOpenEditBooking(b)}
                          className="inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg border border-[#d6cec3] bg-white hover:bg-[#ebe3d7] text-xs font-semibold text-[#1e382b] transition cursor-pointer"
                          title="Edit booking"
                        >
                          <Edit2 className="h-3.5 w-3.5" />
                          <span>Edit</span>
                        </button>
                      )}

                      {canManagePayments && adv > 0 && (
                        <button
                          type="button"
                          onClick={() => handleOpenRefundModal(b)}
                          className="inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg border border-sky-200 bg-sky-50 hover:bg-sky-100 text-xs font-semibold text-sky-800 transition cursor-pointer"
                          title="Manage refunds"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          <span>Refund</span>
                        </button>
                      )}

                      {canCancelBooking(b) && (
                        <button
                          type="button"
                          onClick={() => handleOpenCancelModal(b)}
                          className="inline-flex items-center justify-center gap-1 py-1.5 px-2.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 transition cursor-pointer"
                          title="Cancel booking"
                        >
                          <X className="h-3.5 w-3.5" />
                          <span>Cancel</span>
                        </button>
                      )}

                      {canDeleteBooking(b) && (
                        <button
                          onClick={() => handleDeleteBooking(b)}
                          className="inline-flex items-center justify-center p-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 transition cursor-pointer"
                          title="Delete to Recycle Bin"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          ) : (
            <div className="col-span-full py-10 text-center text-xs text-[#7a6f60] font-medium">
              {emptyText}
            </div>
          )}
        </div>

        {/* Desktop Table View (>= lg, compact 10-col layout without cutoff) */}
        <div className="hidden lg:block w-full overflow-x-auto">
          <table className="w-full text-left text-xs text-[#1f2421]">
            <thead className="bg-[#faf7f2] text-[10px] xl:text-[11px] font-bold uppercase tracking-wider text-[#7a6f60] border-b border-[#e5ded4] select-none">
              <tr>
                <th className="px-3 py-3 font-bold">Booking # & Hall</th>
                <th className="px-3 py-3 font-bold">Customer</th>
                <th className="px-3 py-3 font-bold">Event & Session</th>
                <th className="px-3 py-3 font-bold">Status</th>
                <th className="px-3 py-3 font-bold text-right">Total Booking</th>
                <th className="px-3 py-3 font-bold text-right">Total Paid</th>
                <th className="px-3 py-3 font-bold text-right">Waived Amount</th>
                <th className="px-3 py-3 font-bold text-right">Remaining Balance</th>
                <th className="px-3 py-3 font-bold text-center">Payment Status</th>
                <th className="px-3 py-3 font-bold text-center">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e5ded4]">
              {isLoading ? (
                <tr>
                  <td colSpan={10} className="px-5 py-12 text-center text-xs text-[#7a6f60]">
                    <div className="flex justify-center">
                      <div className="h-7 w-7 animate-spin rounded-full border-3 border-[#1e382b] border-t-transparent" />
                    </div>
                  </td>
                </tr>
              ) : displayedBookings.length > 0 ? (
                displayedBookings.map((b) => {
                  const isNight = b.session === "NIGHT" || b.notes?.includes("[SESSION:NIGHT]");
                  const fin = computeBookingFinancials(b);
                  const tot = fin.totalBooking;
                  const adv = fin.paid;
                  const waived = fin.waived;
                  const rem = fin.remaining;
                  const paymentStatus = fin.paymentStatus;

                  return (
                    <tr key={b.id} className="hover:bg-[#ebe3d7]/20 transition">
                      {/* Booking # & Hall */}
                      <td className="px-3 py-3 max-w-[165px]">
                        <div className="font-mono font-bold text-[11px] xl:text-xs text-[#1f2421] truncate">
                          {b.bookingNumber}
                        </div>
                        <div className="text-[11px] font-medium text-[#7a6f60] truncate mt-0.5">
                          {b.hall?.name || hallDisplayName}
                        </div>
                      </td>

                      {/* Customer */}
                      <td className="px-3 py-3 max-w-[150px]">
                        <div className="font-semibold text-[#1f2421] truncate">{b.customerName}</div>
                        <div className="text-[11px] text-[#7a6f60] font-mono truncate">{b.customerPhone}</div>
                      </td>

                      {/* Event & Session */}
                      <td className="px-3 py-3 whitespace-nowrap">
                        <div className="font-mono font-medium text-[#1f2421]">{b.eventDate}</div>
                        <div className="text-[11px] text-[#7a6f60] mt-0.5">
                          {isNight ? "☾ Night" : "☼ Day"}
                        </div>
                      </td>

                      {/* Status */}
                      <td className="px-3 py-3 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5 text-[11px] xl:text-xs font-semibold">
                          {b.status === "CONFIRMED" ? (
                            <>
                              <span className="w-2 h-2 rounded-full bg-emerald-600 inline-block" />
                              <span className="text-[#1f2421]">CONFIRMED</span>
                            </>
                          ) : b.status === "HOLD" ? (
                            <>
                              <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />
                              <span className="text-amber-700">HOLD</span>
                            </>
                          ) : b.status === "BLOCKED" ? (
                            <>
                              <span className="w-2 h-2 rounded-full bg-gray-900 inline-block" />
                              <span className="text-gray-900">BLOCKED</span>
                            </>
                          ) : (
                            <>
                              <span className="w-2 h-2 rounded-full border border-[#7a6f60] inline-block" />
                              <span className="text-[#7a6f60]">CANCELLED</span>
                            </>
                          )}
                        </span>
                      </td>

                      {/* Total Booking */}
                      <td className="px-3 py-3 text-right font-semibold text-[#1f2421] whitespace-nowrap tabular-nums">
                        {b.status === "BLOCKED" ? "—" : `PKR ${tot.toLocaleString()}`}
                      </td>

                      {/* Total Paid */}
                      <td className="px-3 py-3 text-right font-semibold text-emerald-800 whitespace-nowrap tabular-nums">
                        {b.status === "BLOCKED" ? "—" : `PKR ${adv.toLocaleString()}`}
                      </td>

                      {/* Waived Amount */}
                      <td className="px-3 py-3 text-right font-semibold text-amber-800 whitespace-nowrap tabular-nums">
                        {b.status === "BLOCKED" ? (
                          "—"
                        ) : waived > 0 ? (
                          <span title={b.waiveReason || "Waived Balance"}>
                            PKR {waived.toLocaleString()}
                          </span>
                        ) : (
                          <span className="text-[#7a6f60] font-normal">PKR 0</span>
                        )}
                      </td>

                      {/* Remaining Balance */}
                      <td className="px-3 py-3 text-right font-semibold text-[#c28e36] whitespace-nowrap tabular-nums">
                        {b.status === "BLOCKED" ? "—" : `PKR ${rem.toLocaleString()}`}
                      </td>

                      {/* Standardized Payment Status Column (+ Refund Status for Cancelled/Refunded) */}
                      <td className="px-2.5 xl:px-3 py-3.5 text-center whitespace-nowrap">
                        {b.status === "BLOCKED" ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                            <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
                            Blocked
                          </span>
                        ) : b.status === "CANCELLED" ? (
                          <div className="inline-flex flex-col items-center gap-1">
                            <span className="inline-flex items-center gap-1.5 rounded-full border border-rose-200 bg-rose-50 px-2.5 py-0.5 text-[11px] font-semibold text-rose-800">
                              <span className="h-1.5 w-1.5 rounded-full bg-rose-600" />
                              Cancelled
                            </span>
                            {adv > 0 && (
                              <span
                                className={`inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                                  fin.refundStatus === "Fully Refunded"
                                    ? "border-sky-200 bg-sky-50 text-sky-800"
                                    : fin.refundStatus === "Partially Refunded"
                                    ? "border-amber-200 bg-amber-50 text-amber-800"
                                    : fin.refundStatus === "Pending Refund"
                                    ? "border-purple-200 bg-purple-50 text-purple-800"
                                    : "border-[#d6cec3] bg-white text-[#7a6f60]"
                                }`}
                              >
                                {fin.refundStatus}
                              </span>
                            )}
                          </div>
                        ) : paymentStatus === "Fully Paid" ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#cce5d6] bg-[#eaf5ef] px-2.5 py-0.5 text-[11px] font-semibold text-[#1e382b]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#1b5e20]" />
                            Fully Paid
                          </span>
                        ) : paymentStatus === "Fully Settled" ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900">
                            <span className="h-1.5 w-1.5 rounded-full bg-amber-600" />
                            Fully Settled
                          </span>
                        ) : paymentStatus === "Partially Paid" ? (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#f4dfb6] bg-[#fef8ed] px-2.5 py-0.5 text-[11px] font-semibold text-[#8a5d12]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#c28e36]" />
                            Partially Paid
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 rounded-full border border-[#fad0d0] bg-[#fdf2f2] px-2.5 py-0.5 text-[11px] font-semibold text-[#991b1b]">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#dc2626]" />
                            Unpaid
                          </span>
                        )}
                      </td>

                      {/* 3-Dot Actions Column */}
                      <td className="px-3 py-3 text-center whitespace-nowrap">
                        {b.status === "BLOCKED" ? (
                          <button
                            type="button"
                            onClick={() => handleUnblock(b)}
                            disabled={unblockMutation.isPending}
                            className="inline-flex items-center gap-1 rounded-md bg-emerald-700 hover:bg-emerald-800 text-white px-2.5 py-1 text-[11px] font-semibold shadow-2xs transition cursor-pointer active:scale-95 disabled:opacity-60"
                            title="Unblock and reopen this date for reservations"
                          >
                            <Unlock className="h-3 w-3" />
                            <span>Reopen</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (actionMenuBookingId === b.id) {
                                setActionMenuBookingId(null);
                                setActionMenuCoords(null);
                                return;
                              }
                              const rect = e.currentTarget.getBoundingClientRect();
                              // Keep the menu clear of the top bar (≈56px) and the screen edges
                              const TOP_SAFE = 64;
                              const EDGE = 12;
                              const GAP = 6;
                              const availBelow = window.innerHeight - rect.bottom - GAP - EDGE;
                              const availAbove = rect.top - GAP - TOP_SAFE;
                              const NEEDED = 340; // roughly the full menu height
                              const openUp = availBelow < NEEDED && availAbove > availBelow;
                              setActionMenuBookingId(b.id);
                              setActionMenuCoords({
                                booking: b,
                                right: Math.max(EDGE, window.innerWidth - rect.right),
                                maxHeight: Math.max(160, openUp ? availAbove : availBelow),
                                ...(openUp
                                  ? { bottom: window.innerHeight - rect.top + GAP }
                                  : { top: rect.bottom + GAP }),
                              });
                            }}
                            className="inline-flex items-center justify-center rounded-lg bg-[#1e382b] hover:bg-[#162a20] text-white px-2.5 py-1 text-xs font-bold tracking-widest transition cursor-pointer active:scale-95"
                            title="Actions menu"
                          >
                            •••
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })
              ) : (
                <tr>
                  <td colSpan={10} className="px-5 py-10 text-center text-xs text-[#7a6f60] font-medium">
                    {emptyText}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        {/* Portaled 3-Dot Action Menu (Never clipped by table scroll/overflow containers) */}
        {typeof document !== "undefined" &&
          actionMenuCoords &&
          actionMenuBookingId === actionMenuCoords.booking.id &&
          (() => {
            const b = actionMenuCoords.booking;
            const fin = computeBookingFinancials(b);
            const adv = fin.paid;
            const rem = fin.remaining;
            const close = () => {
              setActionMenuBookingId(null);
              setActionMenuCoords(null);
            };
            return createPortal(
              <div
                onClick={(e) => e.stopPropagation()}
                style={{
                  position: "fixed",
                  top: actionMenuCoords.top,
                  bottom: actionMenuCoords.bottom,
                  right: actionMenuCoords.right,
                  maxHeight: actionMenuCoords.maxHeight,
                }}
                className="w-56 max-w-[calc(100vw-24px)] overflow-y-auto overscroll-contain rounded-xl border border-[#e5ded4] bg-white p-1.5 shadow-2xl z-[70] text-left animate-in fade-in zoom-in-95 duration-100"
              >
                {/* 1. View Details */}
                <button
                  type="button"
                  onClick={() => {
                    setSelectedBooking(b);
                    close();
                  }}
                  className="w-full flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#1f2421] hover:bg-[#faf7f2] transition cursor-pointer"
                >
                  <Eye className="h-3.5 w-3.5 text-[#7a6f60]" />
                  <span>View Details</span>
                </button>

                {/* 1b. Edit Booking */}
                {b.status !== "CANCELLED" && (
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      handleOpenEditBooking(b);
                    }}
                    className="w-full flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#1f2421] hover:bg-[#faf7f2] transition cursor-pointer"
                  >
                    <Edit2 className="h-3.5 w-3.5 text-[#1e382b]" />
                    <span>Edit Booking</span>
                  </button>
                )}

                {/* 2. Receive Payment */}
                {canManagePayments && (
                  <button
                    type="button"
                    disabled={rem <= 0 || b.status === "CANCELLED"}
                    onClick={() => {
                      handleOpenReceivePayment(b);
                      close();
                    }}
                    className="w-full flex items-center gap-2.5 rounded-lg bg-[#eaf5ef] px-3 py-1.5 text-xs font-semibold text-[#1e382b] hover:bg-[#d6ede0] transition cursor-pointer my-0.5 disabled:opacity-45 disabled:cursor-not-allowed"
                  >
                    <CreditCard className="h-3.5 w-3.5 text-[#1e382b]" />
                    <span>Receive Payment</span>
                  </button>
                )}

                {/* 2b. Waive Remaining Amount */}
                {canManagePayments && rem > 0 && b.status !== "CANCELLED" && (
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      handleOpenWaive(b);
                    }}
                    className="w-full flex items-center gap-2.5 rounded-lg bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition cursor-pointer my-0.5"
                  >
                    <BadgePercent className="h-3.5 w-3.5 text-amber-700" />
                    <span>Waive Remaining</span>
                  </button>
                )}

                {/* 3. Payment History */}
                {canViewReceipts && (
                  <button
                    type="button"
                    onClick={() => {
                      setPaymentHistoryBooking(b);
                      close();
                    }}
                    className="w-full flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#1f2421] hover:bg-[#faf7f2] transition cursor-pointer"
                  >
                    <Clock className="h-3.5 w-3.5 text-[#7a6f60]" />
                    <span>Payment History</span>
                  </button>
                )}

                {/* 4. Download Receipt */}
                {canViewReceipts && (
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      handleDownloadReceipt(b);
                    }}
                    className="w-full flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-xs font-medium text-[#1f2421] hover:bg-[#faf7f2] transition cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5 text-[#7a6f60]" />
                    <span>Download Receipt</span>
                  </button>
                )}

                {/* 4b. Manage Refunds */}
                {canManagePayments && (adv > 0 || (b.refunds && b.refunds.length > 0)) && (
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      handleOpenRefundModal(b);
                    }}
                    className="w-full flex items-center gap-2.5 rounded-lg bg-sky-50/70 px-3 py-1.5 text-xs font-semibold text-sky-900 hover:bg-sky-100 transition cursor-pointer my-0.5"
                  >
                    <RotateCcw className="h-3.5 w-3.5 text-sky-700" />
                    <span>Manage Refunds</span>
                  </button>
                )}

                {/* 4c. Cancel Booking */}
                {canCancelBooking(b) && (
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      handleOpenCancelModal(b);
                    }}
                    className="w-full flex items-center gap-2.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 transition cursor-pointer"
                  >
                    <X className="h-3.5 w-3.5 text-rose-600" />
                    <span>Cancel Booking</span>
                  </button>
                )}

                {/* 5. Delete Booking */}
                {canDeleteBooking(b) && (
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      handleDeleteBooking(b);
                    }}
                    className="w-full flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50 transition cursor-pointer border-t border-[#f0eae1] mt-1 pt-1.5"
                  >
                    <Trash2 className="h-3.5 w-3.5 text-rose-500" />
                    <span>Delete Booking</span>
                  </button>
                )}
              </div>,
              document.body
            );
          })()}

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
      {/* 4. RECEIVE NEW PAYMENT MODAL (Matches media_1795765706889_e359621c item 3/4) */}
      {/* ============================================================== */}
      <Modal
        isOpen={!!receivePaymentBooking}
        onClose={() => setReceivePaymentBooking(null)}
        maxWidth="max-w-lg"
      >
        {receivePaymentBooking && (
          <div className="font-sans">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-[#e5ded4] pb-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="rounded-lg bg-[#eaf5ef] p-2 text-[#1e382b]">
                  <CreditCard className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-serif text-xl text-[#1f2421] font-semibold leading-tight">
                    Receive New Payment
                  </h3>
                  <p className="text-xs text-[#7a6f60] font-mono mt-0.5">
                    Booking: {receivePaymentBooking.bookingNumber}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setReceivePaymentBooking(null)}
                className="text-[#7a6f60] hover:text-[#1f2421] rounded-lg p-1.5 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Error Message */}
            {paymentError && (
              <div className="mb-4 flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-700 border border-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                <span>{paymentError}</span>
              </div>
            )}

            {/* 3-Box Summary Banner (Exact match to screenshot) */}
            <div className="rounded-xl border border-[#cfe6d8] bg-[#edf6f1] p-3 grid grid-cols-3 divide-x divide-[#bad8c6] text-center mb-4">
              <div className="px-1 sm:px-2">
                <span className="text-[11px] text-[#556b5d] font-semibold block">Total Amount</span>
                <span className="font-bold text-xs sm:text-sm text-[#1e382b]">
                  PKR {Number(receivePaymentBooking.totalAmount || 0).toLocaleString()}
                </span>
              </div>
              <div className="px-1 sm:px-2">
                <span className="text-[11px] text-[#556b5d] font-semibold block">Already Paid</span>
                <span className="font-bold text-xs sm:text-sm text-[#1e382b]">
                  PKR {Number(receivePaymentBooking.advanceAmount || 0).toLocaleString()}
                </span>
              </div>
              <div className="px-1 sm:px-2">
                <span className="text-[11px] text-[#556b5d] font-semibold block">Remaining Balance</span>
                <span className="font-bold text-xs sm:text-sm text-[#1e382b]">
                  PKR {Number(receivePaymentBooking.remainingAmount || 0).toLocaleString()}
                </span>
              </div>
            </div>

            {/* Payment Form */}
            <form onSubmit={handleInstallmentSubmit} className="space-y-4">
              {/* Payment Amount with PKR badge */}
              <div>
                <label className="block text-xs font-bold text-[#1f2421] mb-1.5">
                  Payment Amount
                </label>
                <div className="flex rounded-xl overflow-hidden border border-[#d6cec3] focus-within:border-[#1e382b] focus-within:ring-1 focus-within:ring-[#1e382b]/30 bg-white">
                  <span className="inline-flex items-center justify-center px-4 bg-[#1e382b] text-white font-bold text-xs tracking-wider">
                    PKR
                  </span>
                  <NumberInput
                    required
                    min={1}
                    max={Number(receivePaymentBooking.remainingAmount || 0)}
                    value={installmentForm.amount === "" ? "" : installmentForm.amount}
                    onChange={(e) =>
                      setInstallmentForm({
                        ...installmentForm,
                        amount: e.target.value === "" ? "" : Number(e.target.value),
                      })
                    }
                    placeholder="50,000"
                    className="w-full px-3.5 py-2.5 text-base font-bold text-[#1f2421] focus:outline-none bg-transparent"
                  />
                </div>
              </div>

              {/* Payment Method Cards (Exact 4 Cards from screenshot) */}
              <div>
                <label className="block text-xs font-bold text-[#1f2421] mb-1.5">
                  Payment Method
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  {/* Cash */}
                  <button
                    type="button"
                    onClick={() => setInstallmentForm({ ...installmentForm, method: "CASH" })}
                    className={`relative flex flex-col items-center justify-center p-3 rounded-xl border transition cursor-pointer ${
                      installmentForm.method === "CASH"
                        ? "border-2 border-emerald-600 bg-emerald-50/50 shadow-2xs"
                        : "border-[#d6cec3] bg-white hover:bg-[#faf7f2]"
                    }`}
                  >
                    {installmentForm.method === "CASH" && (
                      <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center">
                        <Check className="h-2.5 w-2.5 stroke-[3]" />
                      </span>
                    )}
                    <Banknote className="h-5 w-5 text-emerald-700 mb-1" />
                    <span className="text-xs font-semibold text-[#1f2421]">Cash</span>
                  </button>

                  {/* Bank Transfer */}
                  <button
                    type="button"
                    onClick={() => setInstallmentForm({ ...installmentForm, method: "BANK_TRANSFER" })}
                    className={`relative flex flex-col items-center justify-center p-3 rounded-xl border transition cursor-pointer ${
                      installmentForm.method === "BANK_TRANSFER"
                        ? "border-2 border-emerald-600 bg-emerald-50/50 shadow-2xs"
                        : "border-[#d6cec3] bg-white hover:bg-[#faf7f2]"
                    }`}
                  >
                    {installmentForm.method === "BANK_TRANSFER" && (
                      <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center">
                        <Check className="h-2.5 w-2.5 stroke-[3]" />
                      </span>
                    )}
                    <Landmark className="h-5 w-5 text-slate-700 mb-1" />
                    <span className="text-xs font-semibold text-[#1f2421]">Bank Transfer</span>
                  </button>

                  {/* JazzCash */}
                  <button
                    type="button"
                    onClick={() => setInstallmentForm({ ...installmentForm, method: "JAZZCASH" })}
                    className={`relative flex flex-col items-center justify-center p-3 rounded-xl border transition cursor-pointer ${
                      installmentForm.method === "JAZZCASH"
                        ? "border-2 border-emerald-600 bg-emerald-50/50 shadow-2xs"
                        : "border-[#d6cec3] bg-white hover:bg-[#faf7f2]"
                    }`}
                  >
                    {installmentForm.method === "JAZZCASH" && (
                      <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center">
                        <Check className="h-2.5 w-2.5 stroke-[3]" />
                      </span>
                    )}
                    <div className="h-5 w-5 rounded-full bg-[#b71c1c] flex items-center justify-center text-[10px] font-bold text-white mb-1">
                      J
                    </div>
                    <span className="text-xs font-semibold text-[#1f2421]">JazzCash</span>
                  </button>

                  {/* EasyPaisa */}
                  <button
                    type="button"
                    onClick={() => setInstallmentForm({ ...installmentForm, method: "EASYPAISA" })}
                    className={`relative flex flex-col items-center justify-center p-3 rounded-xl border transition cursor-pointer ${
                      installmentForm.method === "EASYPAISA"
                        ? "border-2 border-emerald-600 bg-emerald-50/50 shadow-2xs"
                        : "border-[#d6cec3] bg-white hover:bg-[#faf7f2]"
                    }`}
                  >
                    {installmentForm.method === "EASYPAISA" && (
                      <span className="absolute top-1.5 right-1.5 w-4 h-4 rounded-full bg-emerald-600 text-white flex items-center justify-center">
                        <Check className="h-2.5 w-2.5 stroke-[3]" />
                      </span>
                    )}
                    <div className="h-5 w-5 rounded-full bg-[#008744] flex items-center justify-center text-[11px] font-bold text-white mb-1">
                      e
                    </div>
                    <span className="text-xs font-semibold text-[#1f2421]">EasyPaisa</span>
                  </button>
                </div>
              </div>

              {/* Payment Date */}
              <div>
                <label className="block text-xs font-bold text-[#1f2421] mb-1.5">
                  Payment Date
                </label>
                <input
                  type="date"
                  required
                  value={installmentForm.date}
                  onChange={(e) => setInstallmentForm({ ...installmentForm, date: e.target.value })}
                  className="w-full rounded-xl border border-[#d6cec3] bg-white px-3.5 py-2.5 text-xs text-[#1f2421] font-mono focus:border-[#1e382b] focus:outline-none"
                />
              </div>

              {/* Transaction Reference (Optional) */}
              <div>
                <label className="block text-xs font-bold text-[#1f2421] mb-1.5">
                  Transaction Reference (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Bank Ref / Transaction ID"
                  value={installmentForm.reference}
                  onChange={(e) => setInstallmentForm({ ...installmentForm, reference: e.target.value })}
                  className="w-full rounded-xl border border-[#d6cec3] bg-white px-3.5 py-2.5 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                />
              </div>

              {/* Notes (Optional) */}
              <div>
                <label className="block text-xs font-bold text-[#1f2421] mb-1.5">
                  Notes (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Second installment received."
                  value={installmentForm.notes}
                  onChange={(e) => setInstallmentForm({ ...installmentForm, notes: e.target.value })}
                  className="w-full rounded-xl border border-[#d6cec3] bg-white px-3.5 py-2.5 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                />
              </div>

              {/* Confirm Payment Button (Exact match to screenshot) */}
              <button
                type="submit"
                disabled={addInstallmentMutation.isPending}
                className="w-full mt-2 rounded-xl bg-[#1e382b] hover:bg-[#162a20] py-3 text-sm font-semibold text-white shadow-xs transition active:scale-[0.99] flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Check className="h-4 w-4 stroke-[3]" />
                <span>
                  {addInstallmentMutation.isPending ? "Recording Installment..." : "Confirm Payment"}
                </span>
              </button>

              {Number(receivePaymentBooking.remainingAmount || 0) > 0 && (
                <div className="pt-2 border-t border-[#e5ded4] text-center">
                  <button
                    type="button"
                    onClick={() => {
                      const b = receivePaymentBooking;
                      setReceivePaymentBooking(null);
                      handleOpenWaive(b);
                    }}
                    className="inline-flex items-center justify-center gap-1.5 text-xs font-semibold text-amber-800 hover:text-amber-900 bg-amber-50 hover:bg-amber-100 border border-amber-200 px-3.5 py-2 rounded-xl w-full transition cursor-pointer"
                  >
                    <BadgePercent className="h-4 w-4 text-amber-700" />
                    <span>
                      Customer not paying full balance? Waive Remaining (PKR{" "}
                      {Number(receivePaymentBooking.remainingAmount || 0).toLocaleString()})
                    </span>
                  </button>
                </div>
              )}
            </form>
          </div>
        )}
      </Modal>

      {/* ============================================================== */}
      {/* 5. PAYMENT SUMMARY & PAYMENT HISTORY MODAL (Matches Card 5 & 6) */}
      {/* ============================================================== */}
      <Modal
        isOpen={!!paymentHistoryBooking}
        onClose={() => setPaymentHistoryBooking(null)}
        maxWidth="max-w-2xl"
      >
        {paymentHistoryBooking && (
          <div className="font-sans space-y-5">
            {/* Modal Header */}
            <div className="flex items-center justify-between border-b border-[#e5ded4] pb-3">
              <div>
                <span className="text-xs font-mono font-bold text-[#1e382b]">
                  Booking #{paymentHistoryBooking.bookingNumber}
                </span>
                <h3 className="font-serif text-xl text-[#1f2421] font-semibold">
                  Payment Summary & Installment History
                </h3>
                <p className="text-xs text-[#7a6f60] mt-0.5">
                  {paymentHistoryBooking.customerName} • {paymentHistoryBooking.hall?.name || hallDisplayName}
                </p>
              </div>
              <button
                onClick={() => setPaymentHistoryBooking(null)}
                className="text-[#7a6f60] hover:text-[#1f2421] rounded-lg p-1.5 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* CARD 5: Payment Summary (Exact visual match to screenshot item 5) */}
            <div className="rounded-2xl border border-[#e5ded4] bg-white p-5 shadow-xs space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <div className="w-6 h-6 rounded-full bg-[#16a34a] text-white flex items-center justify-center">
                    <Check className="h-4 w-4 stroke-[3]" />
                  </div>
                  <h4 className="font-serif text-lg font-bold text-[#1f2421]">Payment Summary</h4>
                </div>
                <div className="flex items-center gap-2">
                  {Number(paymentHistoryBooking.remainingAmount || 0) > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        const b = paymentHistoryBooking;
                        setPaymentHistoryBooking(null);
                        handleOpenWaive(b);
                      }}
                      className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 px-2.5 py-1.5 text-xs font-semibold text-amber-800 transition cursor-pointer"
                    >
                      <BadgePercent className="h-3.5 w-3.5" />
                      <span>Waive Balance</span>
                    </button>
                  )}
                  <button
                    onClick={() => {
                      const b = paymentHistoryBooking;
                      setPaymentHistoryBooking(null);
                      handleOpenReceivePayment(b);
                    }}
                    disabled={Number(paymentHistoryBooking.remainingAmount || 0) <= 0}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-3 py-1.5 text-xs font-semibold text-white transition cursor-pointer disabled:opacity-40"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    <span>Receive Installment</span>
                  </button>
                </div>
              </div>

              {/* Financial Lines */}
              <div className="space-y-2 text-sm divide-y divide-[#f0eae1] pt-1">
                <div className="flex justify-between py-1">
                  <span className="text-[#7a6f60] font-medium">Total Amount</span>
                  <span className="font-bold text-[#1f2421]">
                    PKR {Number(paymentHistoryBooking.totalAmount || 0).toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between py-1 text-emerald-800">
                  <span className="font-medium">Total Paid (Cash / Bank Received)</span>
                  <span className="font-bold">
                    PKR {Number(paymentHistoryBooking.advanceAmount || 0).toLocaleString()}
                  </span>
                </div>
                {Number(paymentHistoryBooking.waivedAmount || 0) > 0 && (
                  <div className="flex justify-between items-start py-1 text-amber-800">
                    <div>
                      <span className="font-medium block">Waived / Discount (Not Received)</span>
                      {paymentHistoryBooking.waiveReason && (
                        <span className="text-[11px] text-[#7a6f60] italic">
                          Reason: {paymentHistoryBooking.waiveReason}
                        </span>
                      )}
                    </div>
                    <span className="font-bold">
                      - PKR {Number(paymentHistoryBooking.waivedAmount || 0).toLocaleString()}
                    </span>
                  </div>
                )}
                <div className="flex justify-between py-1 text-[#c28e36]">
                  <span className="font-bold">Remaining</span>
                  <span className="font-bold text-base">
                    PKR {Number(paymentHistoryBooking.remainingAmount || 0).toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Status Banner */}
              {Number(paymentHistoryBooking.remainingAmount || 0) <= 0 ? (
                Number(paymentHistoryBooking.waivedAmount || 0) > 0 ? (
                  <div className="rounded-xl bg-amber-50 border border-amber-200 py-2.5 text-center text-sm font-semibold text-amber-900 flex items-center justify-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-amber-700" />
                    <span>Fully Settled (Payments + Waived Discount)</span>
                  </div>
                ) : (
                  <div className="rounded-xl bg-[#eaf5ef] border border-[#cce5d6] py-2.5 text-center text-sm font-semibold text-[#1e382b] flex items-center justify-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-[#1b5e20]" />
                    <span>Fully Paid</span>
                  </div>
                )
              ) : Number(paymentHistoryBooking.advanceAmount || 0) > 0 ? (
                <div className="rounded-xl bg-[#fef8ed] border border-[#f4dfb6] py-2.5 text-center text-sm font-semibold text-[#8a5d12] flex items-center justify-center gap-2">
                  <Clock className="h-4 w-4 text-[#c28e36]" />
                  <span>Partially Paid</span>
                </div>
              ) : (
                <div className="rounded-xl bg-[#fdf2f2] border border-[#fad0d0] py-2.5 text-center text-sm font-semibold text-[#991b1b] flex items-center justify-center gap-2">
                  <AlertCircle className="h-4 w-4 text-[#dc2626]" />
                  <span>Unpaid</span>
                </div>
              )}

              {/* Percentage Progress Bar */}
              {(() => {
                const tot = Number(paymentHistoryBooking.totalAmount) || 1;
                const paid = Number(paymentHistoryBooking.advanceAmount) || 0;
                const waived = Number(paymentHistoryBooking.waivedAmount) || 0;
                const paidPct = Math.min(100, Math.round((paid / tot) * 100));
                const waivedPct = Math.min(100 - paidPct, Math.round((waived / tot) * 100));
                return (
                  <div className="space-y-1.5 pt-1">
                    <div className="w-full bg-[#e5ded4] rounded-full h-2.5 overflow-hidden flex">
                      {paidPct > 0 && (
                        <div
                          className="bg-[#16a34a] h-2.5 transition-all duration-500"
                          style={{ width: `${paidPct}%` }}
                        />
                      )}
                      {waivedPct > 0 && (
                        <div
                          className="bg-amber-400 h-2.5 transition-all duration-500"
                          style={{ width: `${waivedPct}%` }}
                          title={`Waived Discount: ${waivedPct}%`}
                        />
                      )}
                    </div>
                    <p className="text-center text-xs font-bold text-[#1e382b]">
                      {paidPct}% Paid Received
                      {waived > 0 ? ` • ${waivedPct}% Waived (Settled ${Math.min(100, paidPct + waivedPct)}%)` : ""}
                    </p>
                  </div>
                );
              })()}
            </div>

            {/* CARD 6: Payment History Table (Exact visual match to screenshot item 6) */}
            <div className="rounded-2xl border border-[#e5ded4] bg-white p-5 shadow-xs space-y-3">
              <div className="flex items-center justify-between border-b border-[#e5ded4] pb-2.5">
                <div className="flex items-center gap-2">
                  <Clock className="h-4 w-4 text-[#1e382b]" />
                  <h4 className="font-serif text-base font-bold text-[#1f2421]">Payment History</h4>
                </div>
                <Link
                  href="/dashboard/payments"
                  className="text-xs font-semibold text-[#1e382b] hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <span>View All</span>
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>

              {/* Transactions Table */}
              {paymentHistoryBooking.payments && paymentHistoryBooking.payments.length > 0 ? (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs text-[#1f2421]">
                    <thead className="bg-[#faf7f2] text-[11px] font-bold uppercase text-[#7a6f60] border-b border-[#e5ded4]">
                      <tr>
                        <th className="py-2 px-3">#</th>
                        <th className="py-2 px-3">Date</th>
                        <th className="py-2 px-3">Amount</th>
                        <th className="py-2 px-3">Method</th>
                        <th className="py-2 px-3">Reference</th>
                        <th className="py-2 px-3 text-right">Receipt</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#e5ded4]">
                      {paymentHistoryBooking.payments.map((p: any, idx: number) => {
                        const countRev = paymentHistoryBooking.payments!.length - idx;
                        const numStr = `#${String(countRev).padStart(3, "0")}`;
                        const pDate = p.paymentDate
                          ? new Date(p.paymentDate).toLocaleDateString("en-GB", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })
                          : new Date(p.createdAt).toLocaleDateString("en-GB", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            });

                        let methodDisplay = p.method || "Cash";
                        if (p.transactionReference?.includes("JazzCash")) methodDisplay = "JazzCash";
                        else if (p.transactionReference?.includes("EasyPaisa")) methodDisplay = "EasyPaisa";
                        else if (methodDisplay === "BANK_TRANSFER") methodDisplay = "Bank Transfer";
                        else if (methodDisplay === "CASH") methodDisplay = "Cash";

                        return (
                          <tr key={p.id} className="hover:bg-[#faf7f2] transition">
                            <td className="py-2.5 px-3 font-mono font-bold text-[#7a6f60]">
                              {numStr}
                            </td>
                            <td className="py-2.5 px-3 font-mono">{pDate}</td>
                            <td className="py-2.5 px-3 font-bold text-[#1e382b]">
                              PKR {Number(p.amount).toLocaleString()}
                            </td>
                            <td className="py-2.5 px-3">
                              <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-[#faf7f2] border border-[#e5ded4] text-[11px] font-medium">
                                {methodDisplay}
                              </span>
                            </td>
                            <td className="py-2.5 px-3 text-[#7a6f60] font-mono text-[11px]">
                              {p.transactionReference || "-"}
                            </td>
                            <td className="py-2.5 px-3 text-right">
                              <button
                                onClick={() => {
                                  setReceiptPayment({
                                    payment: p,
                                    booking: paymentHistoryBooking,
                                  });
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#d6cec3] bg-white hover:bg-[#faf7f2] text-[11px] font-semibold text-[#1e382b] transition cursor-pointer"
                                title="Print installment receipt"
                              >
                                <Printer className="h-3 w-3" />
                                <span>Receipt</span>
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="py-8 text-center text-xs text-[#7a6f60]">
                  <p>No separate installment records found for this booking yet.</p>
                  {Number(paymentHistoryBooking.remainingAmount || 0) > 0 && (
                    <button
                      onClick={() => {
                        const b = paymentHistoryBooking;
                        setPaymentHistoryBooking(null);
                        handleOpenReceivePayment(b);
                      }}
                      className="mt-2.5 inline-flex items-center gap-1.5 rounded-lg bg-[#1e382b] text-white px-3 py-1.5 text-xs font-semibold cursor-pointer"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      <span>Receive First Installment</span>
                    </button>
                  )}
                </div>
              )}

              {/* Separate Waived Discount Record (Never counted as received cash) */}
              {Number(paymentHistoryBooking.waivedAmount || 0) > 0 && (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                  <div className="flex items-start gap-2.5">
                    <BadgePercent className="h-4 w-4 text-amber-700 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-bold text-amber-900">
                        Balance Waived / Discount Applied (Separate from Received Payments)
                      </p>
                      <p className="text-amber-800 mt-0.5">
                        Reason: <strong>{paymentHistoryBooking.waiveReason || "Customer Discount"}</strong>
                        {paymentHistoryBooking.waivedAt && (
                          <span className="ml-2 text-[11px] text-amber-700 font-mono">
                            ({new Date(paymentHistoryBooking.waivedAt).toLocaleDateString("en-GB", {
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })})
                          </span>
                        )}
                      </p>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="inline-block rounded-lg bg-white border border-amber-300 px-2.5 py-1 font-bold text-amber-900">
                      PKR {Number(paymentHistoryBooking.waivedAmount || 0).toLocaleString()}
                    </span>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </Modal>

      {/* ============================================================== */}
      {/* 6. DOWNLOAD / PRINT OFFICIAL RECEIPT VOUCHER MODAL             */}
      {/* ============================================================== */}
      <Modal
        isOpen={!!receiptPayment}
        onClose={() => setReceiptPayment(null)}
        maxWidth="max-w-xl"
      >
        {receiptPayment && (
          <div className="font-sans">
            {/* Top Bar with Print & Close */}
            <div className="flex items-center justify-between border-b border-[#e5ded4] pb-3 mb-4 print:hidden">
              <div className="flex items-center gap-2">
                <Receipt className="h-5 w-5 text-[#1e382b]" />
                <h3 className="font-serif text-xl text-[#1f2421] font-semibold">
                  Official Payment Voucher
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handlePrint}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-3.5 py-1.5 text-xs font-semibold text-white transition cursor-pointer shadow-xs"
                >
                  <Printer className="h-4 w-4" />
                  <span>Print Voucher</span>
                </button>
                <button
                  type="button"
                  onClick={() => setReceiptPayment(null)}
                  className="text-[#7a6f60] hover:text-[#1f2421] rounded-lg p-1.5 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            {/* Printable Voucher Slip (A4 / Thermal voucher ready) */}
            <div className="printable-area rounded-2xl border border-[#d6cec3] bg-white p-6 space-y-5 text-xs text-[#1f2421] shadow-2xs">
              {/* Slip Header */}
              <div className="flex items-start justify-between border-b border-[#e5ded4] pb-4">
                <div>
                  <h2 className="font-serif text-2xl font-bold text-[#1e382b] tracking-tight">
                    {receiptPayment.booking.hall?.name || hallDisplayName}
                  </h2>
                  <p className="text-xs text-[#7a6f60] mt-0.5">
                    {receiptPayment.booking.hall?.city || "Authorized Event Venue"}
                  </p>
                  <p className="text-[11px] text-[#7a6f60] font-mono mt-0.5">
                    Official Hall Management Receipt
                  </p>
                </div>
                <div className="text-right">
                  <span className="inline-block rounded-md bg-[#eaf5ef] px-2.5 py-1 text-xs font-bold font-mono text-[#1e382b]">
                    {receiptPayment.payment?.id
                      ? `REC-${receiptPayment.payment.id.slice(0, 8).toUpperCase()}`
                      : `REC-${receiptPayment.booking.bookingNumber}`}
                  </span>
                  <p className="text-[11px] text-[#7a6f60] font-mono mt-1">
                    Date:{" "}
                    {receiptPayment.payment?.paymentDate
                      ? new Date(receiptPayment.payment.paymentDate).toLocaleDateString("en-GB", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })
                      : new Date().toLocaleDateString("en-GB", {
                          day: "2-digit",
                          month: "short",
                          year: "numeric",
                        })}
                  </p>
                </div>
              </div>

              {/* Customer & Event Details */}
              <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#faf7f2] p-3.5 border border-[#e5ded4]">
                <div>
                  <span className="text-[10px] text-[#7a6f60] uppercase font-bold tracking-wider">
                    Customer Name
                  </span>
                  <p className="font-bold text-sm text-[#1f2421] mt-0.5">
                    {receiptPayment.booking.customerName}
                  </p>
                  <p className="text-xs text-[#7a6f60] font-mono">
                    {receiptPayment.booking.customerPhone}
                  </p>
                </div>
                <div>
                  <span className="text-[10px] text-[#7a6f60] uppercase font-bold tracking-wider">
                    Booking Reference
                  </span>
                  <p className="font-mono font-bold text-sm text-[#1e382b] mt-0.5">
                    {receiptPayment.booking.bookingNumber}
                  </p>
                  <p className="text-xs text-[#7a6f60]">
                    Event: {receiptPayment.booking.eventDate} (
                    {receiptPayment.booking.session === "NIGHT" ? "Night" : "Day"})
                  </p>
                </div>
              </div>

              {/* Installment Amount Received (Highlighted Banner) */}
              <div className="rounded-xl border border-emerald-300 bg-emerald-50/70 p-4 text-center">
                <span className="text-xs text-emerald-800 font-semibold uppercase tracking-wider block">
                  {receiptPayment.payment ? "Installment Received" : "Total Advance Received"}
                </span>
                <span className="text-2xl font-sans font-semibold tracking-tight tabular-nums whitespace-nowrap text-emerald-900 block mt-1">
                  PKR{" "}
                  {Number(
                    receiptPayment.payment
                      ? receiptPayment.payment.amount
                      : receiptPayment.booking.advanceAmount
                  ).toLocaleString()}
                </span>
                <p className="text-xs text-emerald-700 mt-1">
                  Payment Method:{" "}
                  <strong className="uppercase">
                    {receiptPayment.payment?.method || receiptPayment.payment?.paymentMethod || "CASH"}
                  </strong>
                  {receiptPayment.payment?.transactionReference && (
                    <span className="ml-2 font-mono">
                      (Ref: {receiptPayment.payment.transactionReference})
                    </span>
                  )}
                </p>
              </div>

              {/* Cumulative Financial Summary */}
              <div className="rounded-xl border border-[#e5ded4] bg-white p-3.5 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="text-[#7a6f60]">Total Agreed Hall Rent:</span>
                  <span className="font-bold text-[#1f2421]">
                    PKR {Number(receiptPayment.booking.totalAmount).toLocaleString()}
                  </span>
                </div>
                <div className="flex justify-between text-emerald-800">
                  <span>Total Received to Date:</span>
                  <span className="font-bold">
                    PKR {Number(receiptPayment.booking.advanceAmount).toLocaleString()}
                  </span>
                </div>
                {Number(receiptPayment.booking.waivedAmount || 0) > 0 && (
                  <div className="flex justify-between text-amber-800">
                    <span>
                      Waived / Discount
                      {receiptPayment.booking.waiveReason ? ` (${receiptPayment.booking.waiveReason})` : ""}:
                    </span>
                    <span className="font-bold">
                      - PKR {Number(receiptPayment.booking.waivedAmount).toLocaleString()}
                    </span>
                  </div>
                )}
                <div className="flex justify-between text-[#c28e36] font-bold border-t border-[#e5ded4] pt-2 text-sm">
                  <span>Remaining Balance Due:</span>
                  <span>
                    PKR {Number(receiptPayment.booking.remainingAmount).toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Signatures */}
              <div className="grid grid-cols-2 gap-8 pt-6 border-t border-[#e5ded4] text-center text-xs text-[#7a6f60]">
                <div>
                  <div className="border-b border-[#d6cec3] pb-6 mb-1" />
                  <p className="font-semibold text-[#1f2421]">Authorized Hall Signatory</p>
                  <p className="text-[10px] text-[#7a6f60]">Management Stamp & Sign</p>
                </div>
                <div>
                  <div className="border-b border-[#d6cec3] pb-6 mb-1" />
                  <p className="font-semibold text-[#1f2421]">Customer Signature</p>
                  <p className="text-[10px] text-[#7a6f60]">Acknowledgment of Payment</p>
                </div>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* ============================================================== */}
      {/* 7. BOOKING DETAILS & INVOICE MODAL                             */}
      {/* ============================================================== */}
      <Modal
        isOpen={!!selectedBooking}
        onClose={() => setSelectedBooking(null)}
        maxWidth="max-w-2xl"
      >
        {selectedBooking && (
          <div className="printable-area font-sans">
            {/* Official Printable Header (Visible only when printed) */}
            <div className="hidden print:block border-b-2 border-[#1e382b] pb-4 mb-4">
              <div className="flex items-start justify-between">
                <div>
                  <h2 className="text-2xl font-serif font-bold text-[#1e382b] uppercase tracking-tight">
                    {selectedBooking.hall?.name || hallDisplayName}
                  </h2>
                  <p className="text-xs font-bold text-[#7a6f60] uppercase tracking-wider mt-0.5">
                    Official Booking Statement & Customer Invoice
                  </p>
                  <p className="text-[11px] text-[#7a6f60] mt-0.5">
                    Venue Location: {selectedBooking.hall?.city || "Authorized Event Venue"}
                  </p>
                </div>
                <div className="text-right">
                  <span className="inline-block rounded-md bg-[#eaf5ef] border border-[#cce5d6] px-2.5 py-1 text-xs font-bold font-mono text-[#1e382b]">
                    {selectedBooking.bookingNumber}
                  </span>
                  <p className="text-[11px] text-[#7a6f60] font-mono mt-1">
                    Date: {new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}
                  </p>
                  <p className="text-[11px] font-bold text-[#1e382b] mt-0.5">
                    Status: {selectedBooking.status}
                  </p>
                </div>
              </div>
            </div>

            {/* Top Bar (On-screen only) */}
            <div className="flex items-center justify-between border-b border-[#e5ded4] pb-3 mb-4 print:hidden">
              <div>
                <span className="text-xs font-mono font-bold text-[#1e382b]">Booking #{selectedBooking.bookingNumber}</span>
                <h3 className="font-serif text-xl text-[#1f2421] font-normal">Booking Statement & Customer Invoice</h3>
              </div>
              <div className="flex items-center gap-2">
                {selectedBooking.status !== "CANCELLED" && selectedBooking.status !== "BLOCKED" && (
                  <button
                    type="button"
                    onClick={() => {
                      const b = selectedBooking;
                      setSelectedBooking(null);
                      handleOpenEditBooking(b);
                    }}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#d6cec3] bg-white hover:bg-[#ebe3d7] text-xs font-semibold text-[#1e382b] px-2.5 py-1.5 transition cursor-pointer"
                    title="Edit booking"
                  >
                    <Edit2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Edit</span>
                  </button>
                )}
                {canDeleteBooking(selectedBooking) && (
                  <button
                    type="button"
                    onClick={() => handleDeleteBooking(selectedBooking)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 px-2.5 py-1.5 transition cursor-pointer"
                    title="Move to Recycle Bin"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Delete</span>
                  </button>
                )}
                <button
                  onClick={handlePrint}
                  className="rounded-lg p-2 text-[#7a6f60] hover:bg-[#ebe3d7] transition cursor-pointer"
                  title="Print Invoice"
                >
                  <Printer className="h-4 w-4" />
                </button>
                <button
                  onClick={() => setSelectedBooking(null)}
                  className="text-[#7a6f60] hover:text-[#1f2421] rounded-lg p-1 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>

            <div className="space-y-4">
              {selectedBooking.status === "BLOCKED" && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h4 className="font-bold text-xs text-amber-900">Date Currently Blocked</h4>
                    <p className="text-[11px] text-amber-700 mt-0.5">
                      This date is reserved/blocked by hall management. You can reopen it to allow customer bookings immediately.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleUnblock(selectedBooking)}
                    disabled={unblockMutation.isPending}
                    className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white px-3 py-1.5 text-[11px] font-semibold w-full sm:w-auto shrink-0 cursor-pointer shadow-xs transition active:scale-95 disabled:opacity-60"
                  >
                    <Unlock className="h-3 w-3" />
                    <span>Reopen</span>
                  </button>
                </div>
              )}

              <div className="grid grid-cols-2 gap-3.5 rounded-xl bg-white border border-[#e5ded4] p-4 text-xs">
                <div>
                  <span className="text-[#7a6f60] font-medium">Hall Venue</span>
                  <p className="font-bold text-sm text-[#1f2421] mt-0.5">{selectedBooking.hall?.name || hallDisplayName}</p>
                </div>
                <div>
                  <span className="text-[#7a6f60] font-medium">Event Date</span>
                  <p className="font-bold text-sm text-[#1f2421] mt-0.5 font-mono">{selectedBooking.eventDate}</p>
                </div>
                <div>
                  <span className="text-[#7a6f60] font-medium">Customer Name</span>
                  <p className="font-bold text-[#1f2421] mt-0.5">{selectedBooking.customerName}</p>
                </div>
                <div>
                  <span className="text-[#7a6f60] font-medium">Phone Number</span>
                  <p className="font-bold text-[#1f2421] font-mono mt-0.5">{selectedBooking.customerPhone}</p>
                </div>
                <div>
                  <span className="text-[#7a6f60] font-medium">Event Type</span>
                  <p className="font-bold text-[#1f2421] mt-0.5">
                    {formatEventTypeLabel(selectedBooking.eventType)}
                  </p>
                </div>
                <div>
                  <span className="text-[#7a6f60] font-medium">Booking Session</span>
                  <p className="font-bold text-[#1f2421] mt-0.5">
                    {selectedBooking.session === "NIGHT" || selectedBooking.notes?.includes("[SESSION:NIGHT]")
                      ? "☾ Night Session"
                      : "☼ Day Session"}
                  </p>
                </div>
              </div>

              {selectedBooking.status === "HOLD" && (
                <div className="rounded-xl bg-amber-50/80 border border-amber-200/60 p-3 text-xs text-amber-900 flex items-center gap-2">
                  <Clock className="h-4 w-4 shrink-0 text-amber-600" />
                  <span>On hold. This date stays reserved until you confirm or cancel the booking.</span>
                </div>
              )}

              {/* Payment Summary */}
              <div className="rounded-xl border border-[#e5ded4] bg-white p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                  <h4 className="font-bold text-xs uppercase tracking-wider text-[#7a6f60]">Financial Statement</h4>
                  {canManagePayments && (
                    <div className="flex items-center gap-2 print:hidden">
                      {Number(selectedBooking.remainingAmount || 0) > 0 && selectedBooking.status !== "CANCELLED" && selectedBooking.status !== "BLOCKED" && (
                        <button
                          type="button"
                          onClick={() => {
                            const b = selectedBooking;
                            setSelectedBooking(null);
                            handleOpenWaive(b);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 px-3 py-1 text-xs font-semibold text-amber-800 transition cursor-pointer"
                        >
                          <BadgePercent className="h-3.5 w-3.5" />
                          <span>Waive Remaining</span>
                        </button>
                      )}
                      <button
                        onClick={() => {
                          const b = selectedBooking;
                          setSelectedBooking(null);
                          handleOpenReceivePayment(b);
                        }}
                        disabled={Number(selectedBooking.remainingAmount || 0) <= 0}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[#eaf5ef] hover:bg-[#d6ede0] px-3 py-1 text-xs font-semibold text-[#1e382b] transition cursor-pointer disabled:opacity-40"
                      >
                        <CreditCard className="h-3.5 w-3.5" />
                        <span>Receive Payment</span>
                      </button>
                    </div>
                  )}
                </div>
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between">
                    <span className="text-[#7a6f60] font-medium">Total Agreed Rent</span>
                    <span className="font-bold text-[#1f2421]">
                      PKR {Number(selectedBooking.totalAmount).toLocaleString()}
                    </span>
                  </div>
                  <div className="flex justify-between text-emerald-700">
                    <span className="font-medium">Payments Received (Advance & Installments)</span>
                    <span className="font-bold">
                      PKR {Number(selectedBooking.advanceAmount).toLocaleString()}
                    </span>
                  </div>
                  {Number(selectedBooking.waivedAmount || 0) > 0 && (
                    <div className="flex justify-between items-start text-amber-800">
                      <div>
                        <span className="font-medium block">Waived / Discount (Not Counted as Payment)</span>
                        {selectedBooking.waiveReason && (
                          <span className="text-[11px] text-[#7a6f60] italic">
                            Reason: {selectedBooking.waiveReason}
                          </span>
                        )}
                      </div>
                      <span className="font-bold">
                        - PKR {Number(selectedBooking.waivedAmount).toLocaleString()}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between text-[#c28e36] font-bold border-t border-[#e5ded4] pt-2">
                    <span>Remaining Balance Due</span>
                    <span>
                      PKR {Number(selectedBooking.remainingAmount).toLocaleString()}
                    </span>
                  </div>
                  {(Number(selectedBooking.totalRefunded || 0) > 0 ||
                    Number(selectedBooking.pendingRefundAmount || 0) > 0 ||
                    selectedBooking.status === "CANCELLED") && (
                    <div className="mt-2 pt-2 border-t border-dashed border-[#e5ded4] space-y-1.5">
                      <div className="flex justify-between text-sky-800">
                        <span className="font-medium">Total Refunded ({selectedBooking.refundStatus || "No Refund"})</span>
                        <span className="font-bold">
                          PKR {Number(selectedBooking.totalRefunded || 0).toLocaleString()}
                        </span>
                      </div>
                      {Number(selectedBooking.pendingRefundAmount || 0) > 0 && (
                        <div className="flex justify-between text-purple-800">
                          <span className="font-medium">Pending Refund</span>
                          <span className="font-bold">
                            PKR {Number(selectedBooking.pendingRefundAmount || 0).toLocaleString()}
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between text-[#1e382b] font-bold">
                        <span>Net Retained Amount (Received - Refunded)</span>
                        <span>
                          PKR {computeBookingFinancials(selectedBooking).netRetainedAmount.toLocaleString()}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>

              {selectedBooking.status === "CANCELLED" && (
                <div className="rounded-xl border border-rose-200 bg-rose-50/70 p-3.5 text-xs text-rose-900 space-y-1">
                  <p className="font-bold">Booking Cancelled</p>
                  {selectedBooking.cancellationReason && (
                    <p>
                      <span className="font-semibold">Reason:</span> {selectedBooking.cancellationReason}
                    </p>
                  )}
                  <p className="text-[11px] text-rose-700">
                    Original booking and payment history remain preserved for financial auditing.
                  </p>
                </div>
              )}

              {selectedBooking.notes && (
                <div className="rounded-xl bg-white border border-[#e5ded4] p-3 text-xs text-[#7a6f60]">
                  <span className="font-bold text-[#1f2421]">Special Notes:</span> {selectedBooking.notes}
                </div>
              )}

              {selectedBooking.history && selectedBooking.history.length > 0 && (
                <div className="rounded-xl border border-[#e5ded4] bg-white p-4 space-y-2.5 print:hidden">
                  <h4 className="font-bold text-xs uppercase tracking-wider text-[#7a6f60]">
                    Booking & Edit Audit History
                  </h4>
                  <div className="max-h-40 overflow-y-auto divide-y divide-[#f0eae1] text-xs">
                    {selectedBooking.history.map((h: any) => (
                      <div key={h.id} className="py-2 first:pt-0 last:pb-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-bold text-[#1e382b]">
                            {String(h.action || "UPDATED").replace(/_/g, " ")}
                          </span>
                          <span className="text-[10px] font-mono text-[#7a6f60]">
                            {new Date(h.createdAt).toLocaleString("en-GB", {
                              timeZone: "Asia/Karachi",
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                              hour: "2-digit",
                              minute: "2-digit",
                            })}
                          </span>
                        </div>
                        {h.notes && <p className="text-[11px] text-[#1f2421] mt-0.5 break-words">{h.notes}</p>}
                        {h.performedBy && (
                          <p className="text-[10px] text-[#7a6f60] mt-0.5">By: {h.performedBy}</p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Official Printable Signatures (Visible only when printed) */}
              <div className="hidden print:block pt-8 mt-6 border-t border-[#d6cec3]">
                <div className="grid grid-cols-2 gap-12 text-center text-xs">
                  <div>
                    <div className="border-b border-[#1f2421] pb-8 mb-2" />
                    <p className="font-bold text-[#1f2421]">Authorized Hall Management</p>
                    <p className="text-[10px] text-[#7a6f60]">Official Signature & Stamp</p>
                  </div>
                  <div>
                    <div className="border-b border-[#1f2421] pb-8 mb-2" />
                    <p className="font-bold text-[#1f2421]">Customer Acceptance</p>
                  </div>
                </div>
                <p className="text-[9px] text-[#7a6f60] text-center mt-6">
                  This document serves as an official computer-generated statement issued by HallSphere.
                </p>
              </div>
            </div>

            {/* Modal Actions (On-screen only) */}
            <div className="mt-6 flex items-center justify-between border-t border-[#e5ded4] pt-4 print:hidden">
              <div className="flex gap-2">
                {(selectedBooking.status === "HOLD" || selectedBooking.status === "CONFIRMED") &&
                  canCancelBooking(selectedBooking) && (
                  <button
                    type="button"
                    onClick={() => {
                      const b = selectedBooking;
                      setSelectedBooking(null);
                      handleOpenCancelModal(b);
                    }}
                    className="rounded-lg border border-rose-200 bg-rose-50/70 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100 transition cursor-pointer"
                  >
                    {selectedBooking.status === "HOLD" ? "Cancel / Release Hold" : "Cancel Booking"}
                  </button>
                )}
                {canManagePayments &&
                  Number(selectedBooking.totalPaid ?? selectedBooking.advanceAmount ?? 0) > 0 &&
                  selectedBooking.status !== "BLOCKED" && (
                    <button
                      type="button"
                      onClick={() => {
                        const b = selectedBooking;
                        setSelectedBooking(null);
                        handleOpenRefundModal(b);
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100 transition cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>Manage Refunds</span>
                    </button>
                  )}
              </div>

              <div className="flex gap-2">
                {selectedBooking.status === "HOLD" && (
                  <button
                    onClick={() =>
                      confirmMutation.mutate({
                        id: selectedBooking.id,
                        advanceAmount: selectedBooking.advanceAmount || 0,
                      })
                    }
                    className="rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-4 py-2 text-xs font-semibold text-white transition cursor-pointer"
                  >
                    Confirm Reservation
                  </button>
                )}
                <button
                  onClick={() => setSelectedBooking(null)}
                  className="rounded-lg border border-[#d6cec3] bg-white px-4 py-2 text-xs font-semibold text-[#1f2421] hover:bg-[#ebe3d7] transition cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </Modal>

      {/* ============================================================== */}
      {/* 8. CREATE BOOKING MODAL                                        */}
      {/* ============================================================== */}
      <Modal
        isOpen={createModalOpen}
        onClose={() => setCreateModalOpen(false)}
        maxWidth="max-w-xl"
      >
        <div className="font-sans">
          <div className="flex items-center justify-between border-b border-[#e5ded4] pb-3 mb-4">
            <div>
              <h3 className="font-serif text-xl text-[#1f2421] font-normal">Create New Reservation</h3>
              <p className="text-xs text-[#7a6f60] font-normal">Day & Night independent booking sessions supported</p>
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
            {/* Single Hall Venue Display */}
            <div>
              <label className="block text-xs font-bold text-[#1f2421]">Venue / Hall</label>
              <div className="mt-1 relative">
                <input
                  type="text"
                  readOnly
                  disabled
                  value={hallDisplayName}
                  className="w-full rounded-lg border border-[#d6cec3] bg-[#ebe3d7]/40 pl-3.5 pr-10 py-2 text-xs font-bold text-[#1e382b] cursor-not-allowed select-none"
                />
                <Building2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#1e382b]" />
              </div>
              <p className="mt-1 text-[11px] text-[#7a6f60]">
                Automatically linked to your venue from Settings &rsaquo; Hall Profile.
              </p>
            </div>

            {/* Session Selector (Day / Night) */}
            <div>
              <label className="block text-xs font-bold text-[#1f2421]">Booking Session</label>
              <div className="grid grid-cols-2 gap-2.5 mt-1.5">
                <button
                  type="button"
                  onClick={() => setBookingForm((prev) => ({ ...prev, session: "DAY" }))}
                  className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition border cursor-pointer ${
                    bookingForm.session === "DAY"
                      ? "bg-[#1e382b] text-white border-[#1e382b]"
                      : "bg-white text-[#1f2421] border-[#d6cec3] hover:bg-[#faf7f2]"
                  }`}
                >
                  <SunMedium className="h-4 w-4" />
                  <span>☼ Day ({getSessionHoursLabel("DAY", sessionSettings)})</span>
                </button>

                <button
                  type="button"
                  onClick={() => setBookingForm((prev) => ({ ...prev, session: "NIGHT" }))}
                  className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition border cursor-pointer ${
                    bookingForm.session === "NIGHT"
                      ? "bg-[#1e382b] text-white border-[#1e382b]"
                      : "bg-white text-[#1f2421] border-[#d6cec3] hover:bg-[#faf7f2]"
                  }`}
                >
                  <Moon className="h-4 w-4" />
                  <span>☾ Night ({getSessionHoursLabel("NIGHT", sessionSettings)})</span>
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#1f2421]">Customer Name</label>
                <input
                  type="text"
                  required
                  value={bookingForm.customerName}
                  onChange={(e) => setBookingForm({ ...bookingForm, customerName: e.target.value })}
                  placeholder="Muhammad Bilal"
                  className="mt-1 w-full rounded-lg border border-[#d6cec3] bg-white px-3.5 py-2 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#1f2421]">Customer Phone</label>
                <PhoneInput
                  required
                  value={bookingForm.customerPhone}
                  onChange={(e) => setBookingForm({ ...bookingForm, customerPhone: e.target.value })}
                  placeholder="0312-3456789"
                  className="mt-1 w-full rounded-lg border border-[#d6cec3] bg-white px-3.5 py-2 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#1f2421]">Event Date</label>
                <input
                  type="date"
                  required
                  value={bookingForm.eventDate}
                  onChange={(e) => setBookingForm({ ...bookingForm, eventDate: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#d6cec3] bg-white px-3 py-2 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#1f2421]">Event Type</label>
                <select
                  value={bookingForm.eventType}
                  onChange={(e) => setBookingForm({ ...bookingForm, eventType: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-[#d6cec3] bg-white px-3 py-2 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                >
                  {BOOKING_EVENT_TYPES.map((type) => (
                    <option key={type.value} value={type.value}>
                      {type.label}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-bold text-[#1f2421]">Booking Type</label>
                <select
                  value={bookingForm.status}
                  onChange={(e) => setBookingForm({ ...bookingForm, status: e.target.value as any })}
                  className="mt-1 w-full rounded-lg border border-[#d6cec3] bg-white px-3 py-2 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                >
                  <option value="HOLD">Temporary Hold (Token)</option>
                  <option value="CONFIRMED">Confirmed Reservation</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-bold text-[#1f2421]">Total Rent (PKR)</label>
                <NumberInput
                  required
                  placeholder="0"
                  value={bookingForm.totalAmount === 0 || bookingForm.totalAmount === "" ? "" : bookingForm.totalAmount}
                  onChange={(e) => setBookingForm({ ...bookingForm, totalAmount: e.target.value === "" ? "" : Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-[#d6cec3] bg-white px-3.5 py-2 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-bold text-[#1f2421]">Advance Paid (PKR)</label>
                <NumberInput
                  placeholder="0"
                  value={bookingForm.advanceAmount === 0 || bookingForm.advanceAmount === "" ? "" : bookingForm.advanceAmount}
                  onChange={(e) => setBookingForm({ ...bookingForm, advanceAmount: e.target.value === "" ? "" : Number(e.target.value) })}
                  className="mt-1 w-full rounded-lg border border-[#d6cec3] bg-white px-3.5 py-2 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                />
              </div>
            </div>

            {bookingForm.status === "HOLD" && (
              <p className="rounded-lg bg-amber-50 border border-amber-200/70 px-3 py-2 text-[11px] text-amber-900">
                This date stays on hold until you confirm or cancel it. It never expires automatically.
              </p>
            )}

            <div>
              <label className="block text-xs font-bold text-[#1f2421]">Special Notes</label>
              <textarea
                rows={2}
                value={bookingForm.notes}
                onChange={(e) => setBookingForm({ ...bookingForm, notes: e.target.value })}
                placeholder="Stage decor theme, DJ sound timing, catering details..."
                className="mt-1 w-full rounded-lg border border-[#d6cec3] bg-white p-2.5 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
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
                disabled={createMutation.isPending}
                className="rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-5 py-2 text-xs font-semibold text-white disabled:opacity-50 active:scale-95 transition cursor-pointer shadow-xs"
              >
                {createMutation.isPending ? "Creating..." : "Save Booking"}
              </button>
            </div>
          </form>
        </div>
      </Modal>

      {/* ============================================================== */}
      {/* 9. WAIVE REMAINING BALANCE MODAL                               */}
      {/* ============================================================== */}
      <Modal
        isOpen={!!waiveBooking}
        onClose={() => setWaiveBooking(null)}
        maxWidth="max-w-lg"
      >
        {waiveBooking && (
          <div className="font-sans">
            <div className="flex items-center justify-between border-b border-[#e5ded4] pb-3 mb-4">
              <div className="flex items-center gap-2.5">
                <div className="rounded-lg bg-amber-100 p-2 text-amber-800">
                  <BadgePercent className="h-5 w-5" />
                </div>
                <div>
                  <h3 className="font-serif text-xl text-[#1f2421] font-semibold leading-tight">
                    Waive Remaining Amount
                  </h3>
                  <p className="text-xs text-[#7a6f60] font-mono mt-0.5">
                    Booking: {waiveBooking.bookingNumber} • {waiveBooking.customerName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setWaiveBooking(null)}
                className="text-[#7a6f60] hover:text-[#1f2421] rounded-lg p-1.5 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {waiveError && (
              <div className="mb-4 flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-700 border border-rose-200">
                <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                <span>{waiveError}</span>
              </div>
            )}

            {/* Financial Overview Banner */}
            <div className="rounded-xl border border-amber-200 bg-amber-50/70 p-3 grid grid-cols-3 divide-x divide-amber-200 text-center mb-4">
              <div className="px-1 sm:px-2">
                <span className="text-[11px] text-[#7a6f60] font-semibold block">Total Agreed</span>
                <span className="font-bold text-xs sm:text-sm text-[#1f2421]">
                  PKR {Number(waiveBooking.totalAmount || 0).toLocaleString()}
                </span>
              </div>
              <div className="px-1 sm:px-2">
                <span className="text-[11px] text-emerald-700 font-semibold block">Cash Received</span>
                <span className="font-bold text-xs sm:text-sm text-emerald-800">
                  PKR {Number(waiveBooking.advanceAmount || 0).toLocaleString()}
                </span>
              </div>
              <div className="px-1 sm:px-2">
                <span className="text-[11px] text-amber-800 font-semibold block">Remaining Due</span>
                <span className="font-bold text-xs sm:text-sm text-amber-900">
                  PKR {Number(waiveBooking.remainingAmount || 0).toLocaleString()}
                </span>
              </div>
            </div>

            <form onSubmit={handleWaiveSubmit} className="space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-bold text-[#1f2421]">
                    Amount to Waive (PKR)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setWaiveForm((prev) => ({
                        ...prev,
                        amount: Number(waiveBooking.remainingAmount || 0),
                      }))
                    }
                    className="text-[11px] font-semibold text-[#1e382b] underline cursor-pointer"
                  >
                    Waive Full Remaining (PKR {Number(waiveBooking.remainingAmount || 0).toLocaleString()})
                  </button>
                </div>
                <div className="flex rounded-xl overflow-hidden border border-[#d6cec3] focus-within:border-[#1e382b] bg-white">
                  <span className="inline-flex items-center justify-center px-4 bg-amber-700 text-white font-bold text-xs tracking-wider">
                    PKR
                  </span>
                  <NumberInput
                    required
                    min={1}
                    max={Number(waiveBooking.remainingAmount || 0)}
                    value={waiveForm.amount === "" ? "" : waiveForm.amount}
                    onChange={(e) =>
                      setWaiveForm({
                        ...waiveForm,
                        amount: e.target.value === "" ? "" : Number(e.target.value),
                      })
                    }
                    className="w-full px-3.5 py-2.5 text-base font-bold text-[#1f2421] focus:outline-none bg-transparent"
                  />
                </div>
                <p className="mt-1 text-[11px] text-[#7a6f60]">
                  New remaining balance after waiving:{" "}
                  <strong className="text-[#1e382b]">
                    PKR{" "}
                    {Math.max(
                      0,
                      Number(waiveBooking.remainingAmount || 0) - (Number(waiveForm.amount) || 0)
                    ).toLocaleString()}
                  </strong>
                </p>
              </div>

              <div>
                <label className="block text-xs font-bold text-[#1f2421] mb-1.5">
                  Reason for Waiving <span className="text-rose-600">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={waiveForm.reason}
                  onChange={(e) => setWaiveForm({ ...waiveForm, reason: e.target.value })}
                  placeholder="e.g. Customer Discount, Final Settlement Adjustment..."
                  className="w-full rounded-xl border border-[#d6cec3] bg-white px-3.5 py-2.5 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                />
                {/* Quick Preset Reasons */}
                <div className="flex flex-wrap gap-1.5 mt-2">
                  {[
                    "Customer Discount",
                    "Special Courtesy Discount",
                    "Final Settlement Adjustment",
                    "VIP / Family Discount",
                  ].map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setWaiveForm((prev) => ({ ...prev, reason: preset }))}
                      className="rounded-full border border-[#d6cec3] bg-[#faf7f2] hover:bg-[#ebe3d7] px-2.5 py-1 text-[11px] font-medium text-[#1f2421] transition cursor-pointer"
                    >
                      {preset}
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl bg-[#faf7f2] border border-[#e5ded4] p-3 text-[11px] text-[#7a6f60] leading-relaxed">
                <strong className="text-[#1f2421]">Accounting Note:</strong> Waived amounts are recorded separately as a discount and are{" "}
                <strong>never counted as received cash payments</strong>. Once remaining balance reaches PKR 0, the booking will automatically be marked as{" "}
                <strong className="text-[#1e382b]">Fully Paid</strong>.
              </div>

              <div className="flex justify-end gap-2.5 pt-2 border-t border-[#e5ded4]">
                <button
                  type="button"
                  onClick={() => setWaiveBooking(null)}
                  className="rounded-lg border border-[#d6cec3] bg-white px-4 py-2 text-xs font-semibold text-[#1f2421] hover:bg-[#faf7f2] transition cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={waiveMutation.isPending}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-amber-700 hover:bg-amber-800 px-5 py-2 text-xs font-semibold text-white disabled:opacity-50 active:scale-95 transition cursor-pointer shadow-xs"
                >
                  <BadgePercent className="h-4 w-4" />
                  <span>{waiveMutation.isPending ? "Waiving..." : "Confirm & Waive Balance"}</span>
                </button>
              </div>
            </form>
          </div>
        )}
      </Modal>

      {/* ============================================================== */}
      {/* 10. EDIT BOOKING MODAL (Phase 3)                               */}
      {/* ============================================================== */}
      <Modal
        isOpen={!!editingBooking}
        onClose={() => setEditingBooking(null)}
        maxWidth="max-w-xl"
      >
        {editingBooking && (() => {
          const fin = computeBookingFinancials(editingBooking);
          const oldTotal = fin.totalBooking;
          const paidAmount = fin.paid;
          const waivedAmount = fin.waived;
          const newTotal = Number(editForm.totalAmount) || 0;
          const priceDiff = newTotal - oldTotal;
          const newRemaining = Math.max(0, newTotal - paidAmount - waivedAmount);
          const isFullyPaid = fin.remaining <= 0 && oldTotal > 0;
          const financialChanged = newTotal !== oldTotal;

          return (
            <div className="font-sans">
              <div className="flex items-center justify-between border-b border-[#e5ded4] pb-3 mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="rounded-lg bg-[#eaf5ef] p-2 text-[#1e382b]">
                    <Edit2 className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="font-serif text-xl text-[#1f2421] font-normal leading-tight">
                      Edit Booking
                    </h3>
                    <p className="text-xs text-[#7a6f60] font-mono mt-0.5">
                      #{editingBooking.bookingNumber} · Payments preserved automatically
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setEditingBooking(null)}
                  className="text-[#7a6f60] hover:text-[#1f2421] rounded-lg p-1.5 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {editError && (
                <div
                  role="alert"
                  ref={(el) => el?.scrollIntoView({ behavior: "smooth", block: "nearest" })}
                  className="mb-4 flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-700 border border-rose-200"
                >
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                  <span>{editError}</span>
                </div>
              )}

              <form onSubmit={handleEditBookingSubmit} className="space-y-4">
                {/* Date, Session, Event Type */}
                <div>
                  <label className="block text-xs font-bold text-[#1f2421] mb-1">Booking Status</label>
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#d6cec3] bg-[#faf7f2] p-1 max-w-md">
                    <button
                      type="button"
                      onClick={() => setEditForm((prev) => ({ ...prev, status: "CONFIRMED" }))}
                      className={`rounded-lg py-2 text-xs font-bold transition cursor-pointer ${
                        editForm.status === "CONFIRMED" ? "bg-[#1e382b] text-white" : "text-[#7a6f60] hover:text-[#1f2421]"
                      }`}
                    >
                      ✓ Confirmed
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditForm((prev) => ({ ...prev, status: "HOLD" }))}
                      className={`rounded-lg py-2 text-xs font-bold transition cursor-pointer ${
                        editForm.status === "HOLD" ? "bg-amber-500 text-white" : "text-[#7a6f60] hover:text-[#1f2421]"
                      }`}
                    >
                      ◔ Hold
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-[#7a6f60]">
                    {editForm.status === "HOLD"
                      ? "A hold keeps the date reserved until you confirm or cancel it. It never expires on its own."
                      : "Confirmed reservation."}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-xs font-bold text-[#1f2421] mb-1">
                      Event Date <span className="text-rose-600">*</span>
                    </label>
                    <input
                      type="date"
                      required
                      value={editForm.eventDate}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, eventDate: e.target.value }))}
                      className="w-full select-text rounded-xl border border-[#d6cec3] bg-white px-3 py-2 text-xs font-mono text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#1f2421] mb-1">Session</label>
                    <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-[#d6cec3] bg-[#faf7f2] p-1">
                      <button
                        type="button"
                        onClick={() => setEditForm((prev) => ({ ...prev, session: "DAY" }))}
                        className={`rounded-lg py-1.5 text-xs font-bold transition cursor-pointer ${
                          editForm.session === "DAY"
                            ? "bg-[#1e382b] text-white"
                            : "text-[#7a6f60] hover:text-[#1f2421]"
                        }`}
                      >
                        ☼ Day
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditForm((prev) => ({ ...prev, session: "NIGHT" }))}
                        className={`rounded-lg py-1.5 text-xs font-bold transition cursor-pointer ${
                          editForm.session === "NIGHT"
                            ? "bg-[#1e382b] text-white"
                            : "text-[#7a6f60] hover:text-[#1f2421]"
                        }`}
                      >
                        ☾ Night
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-[#1f2421] mb-1">Event Type</label>
                    <select
                      value={editForm.eventType}
                      onChange={(e) => setEditForm((prev) => ({ ...prev, eventType: e.target.value }))}
                      className="w-full rounded-xl border border-[#d6cec3] bg-white px-3 py-2 text-xs font-semibold text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                    >
                      {BOOKING_EVENT_TYPES.map((type) => (
                        <option key={type.value} value={type.value}>
                          {type.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Customer Details */}
                <div className="rounded-xl border border-[#e5ded4] bg-[#faf7f2] p-3.5 space-y-3">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#7a6f60]">
                    Customer Details
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#1f2421] mb-1">
                        Customer Name <span className="text-rose-600">*</span>
                      </label>
                      <input
                        type="text"
                        required
                        value={editForm.customerName}
                        onChange={(e) =>
                          setEditForm((prev) => ({ ...prev, customerName: e.target.value }))
                        }
                        className="w-full select-text rounded-xl border border-[#d6cec3] bg-white px-3 py-2 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#1f2421] mb-1">
                        Phone Number <span className="text-rose-600">*</span>
                      </label>
                      <PhoneInput
                        required
                        value={editForm.customerPhone}
                        onChange={(e) =>
                          setEditForm((prev) => ({ ...prev, customerPhone: e.target.value }))
                        }
                        className="w-full select-text rounded-xl border border-[#d6cec3] bg-white px-3 py-2 text-xs font-mono text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#1f2421] mb-1">Email (Optional)</label>
                      <input
                        type="email"
                        value={editForm.customerEmail}
                        onChange={(e) =>
                          setEditForm((prev) => ({ ...prev, customerEmail: e.target.value }))
                        }
                        placeholder="customer@example.com"
                        className="w-full select-text rounded-xl border border-[#d6cec3] bg-white px-3 py-2 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#1f2421] mb-1">Address (Optional)</label>
                      <input
                        type="text"
                        value={editForm.customerAddress}
                        onChange={(e) =>
                          setEditForm((prev) => ({ ...prev, customerAddress: e.target.value }))
                        }
                        placeholder="Customer address"
                        className="w-full select-text rounded-xl border border-[#d6cec3] bg-white px-3 py-2 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Booking Amount & Live Financial Comparison */}
                <div className="rounded-xl border border-[#cfe6d8] bg-[#edf6f1] p-3.5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <label className="text-xs font-bold text-[#1e382b]">
                      Total Booking Amount (PKR) <span className="text-rose-600">*</span>
                    </label>
                    <NumberInput
                      required
                      min={paidAmount + waivedAmount}
                      value={editForm.totalAmount}
                      onChange={(e) => {
                        setEditForm((prev) => ({
                          ...prev,
                          totalAmount: e.target.value === "" ? "" : Number(e.target.value),
                        }));
                        setConfirmFinancialChange(false);
                      }}
                      className="w-full sm:w-48 select-text rounded-xl border border-[#bad8c6] bg-white px-3 py-1.5 text-sm font-bold font-mono text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center pt-1 border-t border-[#bad8c6]">
                    <div>
                      <span className="text-[10px] text-[#556b5d] font-semibold block">Paid (Preserved)</span>
                      <span className="text-xs font-bold text-emerald-900">
                        PKR {paidAmount.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#556b5d] font-semibold block">Waived</span>
                      <span className="text-xs font-bold text-amber-800">
                        PKR {waivedAmount.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#556b5d] font-semibold block">Price Difference</span>
                      <span
                        className={`text-xs font-bold ${
                          priceDiff > 0
                            ? "text-[#1e382b]"
                            : priceDiff < 0
                            ? "text-rose-700"
                            : "text-[#7a6f60]"
                        }`}
                      >
                        {priceDiff > 0 ? "+" : ""}PKR {priceDiff.toLocaleString()}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-[#556b5d] font-semibold block">New Remaining</span>
                      <span className="text-xs font-bold text-[#c28e36]">
                        PKR {newRemaining.toLocaleString()}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Notes */}
                <div>
                  <label className="block text-xs font-bold text-[#1f2421] mb-1">
                    Event Notes / Special Instructions
                  </label>
                  <textarea
                    rows={2}
                    value={editForm.notes}
                    onChange={(e) => setEditForm((prev) => ({ ...prev, notes: e.target.value }))}
                    placeholder="Optional stage, menu, or timing notes..."
                    className="w-full select-text rounded-xl border border-[#d6cec3] bg-white px-3 py-2 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                  />
                </div>

                {/* Mandatory Confirmation Checkboxes */}
                {isFullyPaid && (
                  <label className="flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmFullyPaidEdit}
                      onChange={(e) => setConfirmFullyPaidEdit(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[#1e382b]"
                    />
                    <span>
                      <strong>Fully Paid Booking Confirmation:</strong> This booking is currently marked{" "}
                      <strong>{fin.paymentStatus}</strong>. Confirm that you want to modify this settled booking while keeping existing payment records intact.
                    </span>
                  </label>
                )}

                {financialChanged && (
                  <label className="flex items-start gap-2.5 rounded-xl border border-[#c28e36]/50 bg-[#fef8ed] p-3 text-xs text-[#8a5d12] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={confirmFinancialChange}
                      onChange={(e) => setConfirmFinancialChange(e.target.checked)}
                      className="mt-0.5 h-4 w-4 accent-[#1e382b]"
                    />
                    <span>
                      <strong>Confirm Financial Change:</strong> Total booking amount will change from{" "}
                      <strong>PKR {oldTotal.toLocaleString()}</strong> to{" "}
                      <strong>PKR {newTotal.toLocaleString()}</strong> (difference:{" "}
                      <strong>{priceDiff > 0 ? "+" : ""}PKR {priceDiff.toLocaleString()}</strong>, new remaining:{" "}
                      <strong>PKR {newRemaining.toLocaleString()}</strong>).
                    </span>
                  </label>
                )}

                <div className="flex justify-end gap-2.5 pt-2 border-t border-[#e5ded4]">
                  <button
                    type="button"
                    onClick={() => setEditingBooking(null)}
                    className="rounded-lg border border-[#d6cec3] bg-white px-4 py-2 text-xs font-semibold text-[#1f2421] hover:bg-[#faf7f2] transition cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={
                      updateBookingMutation.isPending ||
                      (isFullyPaid && !confirmFullyPaidEdit) ||
                      (financialChanged && !confirmFinancialChange)
                    }
                    className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-5 py-2 text-xs font-semibold text-white disabled:opacity-50 active:scale-95 transition cursor-pointer shadow-xs"
                  >
                    <Check className="h-4 w-4" />
                    <span>{updateBookingMutation.isPending ? "Saving..." : "Save Booking Changes"}</span>
                  </button>
                </div>
              </form>
            </div>
          );
        })()}
      </Modal>

      {/* ============================================================== */}
      {/* 11. CANCEL BOOKING & INITIAL REFUND MODAL (Phase 4)            */}
      {/* ============================================================== */}
      <Modal
        isOpen={!!cancelModalBooking}
        onClose={() => setCancelModalBooking(null)}
        maxWidth="max-w-xl"
      >
        {cancelModalBooking && (() => {
          const fin = computeBookingFinancials(cancelModalBooking);
          const receivedAmt = fin.paid;
          const refundableAmt = fin.refundableBalance;
          const plannedRefund =
            cancelRefundMode === "FULL"
              ? refundableAmt
              : cancelRefundMode === "PARTIAL"
              ? Number(cancelRefundAmount) || 0
              : 0;
          const projectedRetained = Math.max(0, receivedAmt - (cancelRefundStatus === "COMPLETED" ? plannedRefund : 0));

          return (
            <div className="font-sans">
              <div className="flex items-center justify-between border-b border-[#e5ded4] pb-3 mb-4">
                <div className="flex items-center gap-2.5">
                  <div className="rounded-lg bg-rose-50 p-2 text-rose-700 border border-rose-200">
                    <AlertCircle className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="font-serif text-xl text-[#1f2421] font-normal leading-tight">
                      Cancel Booking
                    </h3>
                    <p className="text-xs text-[#7a6f60] font-mono mt-0.5">
                      #{cancelModalBooking.bookingNumber} · {cancelModalBooking.customerName} ({cancelModalBooking.eventDate})
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setCancelModalBooking(null)}
                  className="text-[#7a6f60] hover:text-[#1f2421] rounded-lg p-1.5 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {cancelError && (
                <div className="mb-4 flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-700 border border-rose-200">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                  <span>{cancelError}</span>
                </div>
              )}

              <form onSubmit={handleCancelSubmit} className="space-y-4">
                {/* Original Payment History (Preserved) */}
                <div className="rounded-xl border border-[#e5ded4] bg-[#faf7f2] p-3.5 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#7a6f60]">
                      Original Payment History (Preserved)
                    </span>
                    <span className="text-xs font-bold text-[#1e382b]">
                      Total Received: PKR {receivedAmt.toLocaleString()}
                    </span>
                  </div>

                  {cancelModalBooking.payments && cancelModalBooking.payments.length > 0 ? (
                    <div className="max-h-32 overflow-y-auto rounded-lg border border-[#e5ded4] bg-white divide-y divide-[#f0eae1] text-xs">
                      {cancelModalBooking.payments.map((p: any) => (
                        <div key={p.id} className="flex items-center justify-between px-3 py-1.5">
                          <div>
                            <span className="font-bold text-[#1f2421]">
                              PKR {Number(p.amount).toLocaleString()}
                            </span>
                            <span className="ml-2 text-[#7a6f60]">{p.method}</span>
                            {p.transactionReference && (
                              <span className="ml-2 font-mono text-[10px] text-[#7a6f60]">
                                ({p.transactionReference})
                              </span>
                            )}
                          </div>
                          <span className="font-mono text-[11px] text-[#7a6f60]">
                            {new Date(p.paymentDate || p.createdAt).toLocaleDateString("en-GB", {
                              timeZone: "Asia/Karachi",
                              day: "2-digit",
                              month: "short",
                              year: "numeric",
                            })}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-[#7a6f60]">
                      No cash/bank payments have been received for this booking.
                    </p>
                  )}
                </div>

                {/* Cancellation Reason */}
                <div>
                  <label className="block text-xs font-bold text-[#1f2421] mb-1">
                    Cancellation Reason <span className="text-rose-600">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={cancelReason}
                    onChange={(e) => setCancelReason(e.target.value)}
                    placeholder="e.g. Customer Requested Cancellation, Date Postponed..."
                    className="w-full select-text rounded-xl border border-[#d6cec3] bg-white px-3.5 py-2 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                  />
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {[
                      "Customer Requested Cancellation",
                      "Event Postponed",
                      "Family Emergency",
                      "Schedule Conflict",
                    ].map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setCancelReason(preset)}
                        className="rounded-full border border-[#d6cec3] bg-[#faf7f2] hover:bg-[#ebe3d7] px-2.5 py-1 text-[11px] font-medium text-[#1f2421] transition cursor-pointer"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>

                {/* Refund Management during Cancellation */}
                {refundableAmt > 0 && (
                  <div className="rounded-xl border border-[#cfe6d8] bg-[#edf6f1] p-3.5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs font-bold text-[#1e382b]">
                        Refund Decision (Available: PKR {refundableAmt.toLocaleString()})
                      </span>
                      <div className="flex gap-1 rounded-lg bg-white p-0.5 border border-[#bad8c6] text-[11px] font-semibold">
                        {(["NONE", "PARTIAL", "FULL"] as const).map((m) => (
                          <button
                            key={m}
                            type="button"
                            onClick={() => {
                              setCancelRefundMode(m);
                              if (m === "FULL") setCancelRefundAmount(refundableAmt);
                              else if (m === "PARTIAL") setCancelRefundAmount(Math.round(refundableAmt / 2));
                              else setCancelRefundAmount("");
                            }}
                            className={`px-2.5 py-1 rounded-md transition cursor-pointer ${
                              cancelRefundMode === m
                                ? "bg-[#1e382b] text-white"
                                : "text-[#556b5d] hover:text-[#1e382b]"
                            }`}
                          >
                            {m === "NONE" ? "No Refund" : m === "PARTIAL" ? "Partial Refund" : "Full Refund"}
                          </button>
                        ))}
                      </div>
                    </div>

                    {cancelRefundMode !== "NONE" && (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                        <div>
                          <label className="block text-[11px] font-bold text-[#1f2421] mb-1">
                            Refund Amount (PKR)
                          </label>
                          <NumberInput
                            min={1}
                            max={refundableAmt}
                            required
                            readOnly={cancelRefundMode === "FULL"}
                            value={cancelRefundMode === "FULL" ? refundableAmt : cancelRefundAmount}
                            onChange={(e) =>
                              setCancelRefundAmount(
                                e.target.value === "" ? "" : Number(e.target.value)
                              )
                            }
                            className="w-full select-text rounded-lg border border-[#bad8c6] bg-white px-3 py-1.5 text-xs font-bold font-mono text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-[#1f2421] mb-1">
                            Refund Status
                          </label>
                          <select
                            value={cancelRefundStatus}
                            onChange={(e) =>
                              setCancelRefundStatus(e.target.value as "COMPLETED" | "PENDING")
                            }
                            className="w-full rounded-lg border border-[#bad8c6] bg-white px-3 py-1.5 text-xs font-semibold text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                          >
                            <option value="COMPLETED">Completed (Paid to Customer)</option>
                            <option value="PENDING">Pending Refund</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-[#1f2421] mb-1">
                            Refund Method
                          </label>
                          <select
                            value={cancelRefundMethod}
                            onChange={(e) => setCancelRefundMethod(e.target.value)}
                            className="w-full rounded-lg border border-[#bad8c6] bg-white px-3 py-1.5 text-xs font-semibold text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                          >
                            <option value="CASH">Cash</option>
                            <option value="BANK_TRANSFER">Bank Transfer</option>
                            <option value="JAZZCASH">JazzCash</option>
                            <option value="EASYPAISA">EasyPaisa</option>
                            <option value="CHEQUE">Cheque</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-[#1f2421] mb-1">
                            Refund Date
                          </label>
                          <input
                            type="date"
                            value={cancelRefundDate}
                            onChange={(e) => setCancelRefundDate(e.target.value)}
                            className="w-full select-text rounded-lg border border-[#bad8c6] bg-white px-3 py-1.5 text-xs font-mono text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                          />
                        </div>
                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-bold text-[#1f2421] mb-1">
                            Reference Number (Optional)
                          </label>
                          <input
                            type="text"
                            value={cancelRefundRef}
                            onChange={(e) => setCancelRefundRef(e.target.value)}
                            placeholder="Bank / Transaction Reference..."
                            className="w-full select-text rounded-lg border border-[#bad8c6] bg-white px-3 py-1.5 text-xs font-mono text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                          />
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between pt-2 border-t border-[#bad8c6] text-xs">
                      <span className="text-[#556b5d] font-medium">
                        Projected Net Retained Amount:
                      </span>
                      <span className="font-bold text-[#1e382b] font-mono">
                        PKR {projectedRetained.toLocaleString()}
                      </span>
                    </div>
                  </div>
                )}

                {/* Owner Confirmation */}
                <label className="flex items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50/70 p-3 text-xs text-rose-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={cancelConfirmed}
                    onChange={(e) => setCancelConfirmed(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-rose-700"
                  />
                  <span>
                    <strong>Owner Confirmation:</strong> Cancel this booking, release the hall session date, and preserve all original payment & refund records for accounting.
                  </span>
                </label>

                <div className="flex justify-end gap-2.5 pt-2 border-t border-[#e5ded4]">
                  <button
                    type="button"
                    onClick={() => setCancelModalBooking(null)}
                    className="rounded-lg border border-[#d6cec3] bg-white px-4 py-2 text-xs font-semibold text-[#1f2421] hover:bg-[#faf7f2] transition cursor-pointer"
                  >
                    Keep Booking
                  </button>
                  <button
                    type="submit"
                    disabled={cancelMutation.isPending || !cancelConfirmed}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-rose-700 hover:bg-rose-800 px-5 py-2 text-xs font-semibold text-white disabled:opacity-50 active:scale-95 transition cursor-pointer shadow-xs"
                  >
                    <X className="h-4 w-4" />
                    <span>{cancelMutation.isPending ? "Cancelling..." : "Confirm Cancellation"}</span>
                  </button>
                </div>
              </form>
            </div>
          );
        })()}
      </Modal>

      {/* ============================================================== */}
      {/* 12. MANAGE REFUNDS MODAL (Multiple / Partial / Pending Refunds) */}
      {/* ============================================================== */}
      <Modal
        isOpen={!!refundModalBooking}
        onClose={() => setRefundModalBooking(null)}
        maxWidth="max-w-2xl"
      >
        {refundModalBooking && (() => {
          const fin = computeBookingFinancials(refundModalBooking);
          const refundsList = refundModalBooking.refunds || [];

          return (
            <div className="font-sans space-y-4">
              <div className="flex items-center justify-between border-b border-[#e5ded4] pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="rounded-lg bg-sky-50 p-2 text-sky-800 border border-sky-200">
                    <RotateCcw className="h-5 w-5" />
                  </div>
                  <div>
                    <h3 className="font-serif text-xl text-[#1f2421] font-normal leading-tight">
                      Refund Management
                    </h3>
                    <p className="text-xs text-[#7a6f60] font-mono mt-0.5">
                      #{refundModalBooking.bookingNumber} · {refundModalBooking.customerName}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setRefundModalBooking(null)}
                  className="text-[#7a6f60] hover:text-[#1f2421] rounded-lg p-1.5 cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {refundError && (
                <div className="flex items-center gap-2 rounded-xl bg-rose-50 p-3 text-xs text-rose-700 border border-rose-200">
                  <AlertCircle className="h-4 w-4 shrink-0 text-rose-600" />
                  <span>{refundError}</span>
                </div>
              )}

              {/* Summary Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 rounded-xl border border-[#e5ded4] bg-[#faf7f2] p-3 text-center">
                <div>
                  <span className="text-[10px] font-bold uppercase text-[#7a6f60] block">Received</span>
                  <span className="text-xs font-bold text-emerald-800">
                    PKR {fin.paid.toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-[#7a6f60] block">Refunded</span>
                  <span className="text-xs font-bold text-sky-800">
                    PKR {fin.totalRefunded.toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-[#7a6f60] block">Pending</span>
                  <span className="text-xs font-bold text-purple-800">
                    PKR {fin.pendingRefundAmount.toLocaleString()}
                  </span>
                </div>
                <div>
                  <span className="text-[10px] font-bold uppercase text-[#7a6f60] block">Retained</span>
                  <span className="text-xs font-bold text-[#1e382b]">
                    PKR {fin.netRetainedAmount.toLocaleString()}
                  </span>
                </div>
                <div className="col-span-2 sm:col-span-1">
                  <span className="text-[10px] font-bold uppercase text-[#7a6f60] block">Status</span>
                  <span className="inline-block mt-0.5 rounded-full border border-[#d6cec3] bg-white px-2 py-0.5 text-[10px] font-bold text-[#1f2421]">
                    {fin.refundStatus}
                  </span>
                </div>
              </div>

              {/* Existing Refund Transactions */}
              <div className="rounded-xl border border-[#e5ded4] bg-white p-3.5 space-y-2">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#7a6f60]">
                  Separate Refund Transactions
                </h4>
                {refundsList.length > 0 ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#faf7f2] text-[10px] font-bold uppercase text-[#7a6f60] border-b border-[#e5ded4]">
                        <tr>
                          <th className="py-2 px-2">Refund #</th>
                          <th className="py-2 px-2">Date</th>
                          <th className="py-2 px-2">Amount</th>
                          <th className="py-2 px-2">Method</th>
                          <th className="py-2 px-2">Status</th>
                          <th className="py-2 px-2 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#f0eae1]">
                        {refundsList.map((rf: any) => (
                          <tr key={rf.id}>
                            <td className="py-2 px-2 font-mono font-bold text-[#1f2421]">
                              {rf.refundNumber}
                            </td>
                            <td className="py-2 px-2 font-mono text-[#7a6f60]">
                              {new Date(rf.refundDate).toLocaleDateString("en-GB", {
                                timeZone: "Asia/Karachi",
                                day: "2-digit",
                                month: "short",
                                year: "numeric",
                              })}
                            </td>
                            <td className="py-2 px-2 font-bold text-sky-800">
                              PKR {Number(rf.amount).toLocaleString()}
                            </td>
                            <td className="py-2 px-2">
                              <span>{rf.method}</span>
                              {rf.referenceNumber && (
                                <span className="block text-[10px] font-mono text-[#7a6f60]">
                                  Ref: {rf.referenceNumber}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2">
                              <span
                                className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                                  rf.status === "COMPLETED"
                                    ? "border-emerald-200 bg-emerald-50 text-emerald-800"
                                    : "border-purple-200 bg-purple-50 text-purple-800"
                                }`}
                              >
                                {rf.status === "COMPLETED" ? "Completed" : "Pending Refund"}
                              </span>
                            </td>
                            <td className="py-2 px-2 text-right">
                              {rf.status === "PENDING" ? (
                                <button
                                  type="button"
                                  disabled={completeRefundMutation.isPending}
                                  onClick={() => completeRefundMutation.mutate({ refundId: rf.id })}
                                  className="rounded-md bg-[#1e382b] hover:bg-[#162a20] px-2.5 py-1 text-[10px] font-semibold text-white cursor-pointer disabled:opacity-50"
                                >
                                  Mark Completed
                                </button>
                              ) : (
                                <span className="text-[10px] text-[#7a6f60]">Recorded</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-xs text-[#7a6f60] py-2">
                    No refund transactions recorded for this booking yet.
                  </p>
                )}
              </div>

              {/* Add Refund Form */}
              {fin.refundableBalance > 0 ? (
                <form
                  onSubmit={handleCreateRefundSubmit}
                  className="rounded-xl border border-[#d6cec3] bg-[#faf7f2] p-3.5 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-bold text-[#1f2421]">
                      Record Partial / Full Refund
                    </h4>
                    <span className="text-[11px] font-mono font-bold text-[#1e382b]">
                      Available: PKR {fin.refundableBalance.toLocaleString()}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <div>
                      <label className="block text-[11px] font-bold text-[#1f2421] mb-1">
                        Refund Amount (PKR) *
                      </label>
                      <NumberInput
                        required
                        min={1}
                        max={fin.refundableBalance}
                        value={refundForm.amount}
                        onChange={(e) =>
                          setRefundForm((prev) => ({
                            ...prev,
                            amount: e.target.value === "" ? "" : Number(e.target.value),
                          }))
                        }
                        className="w-full select-text rounded-lg border border-[#d6cec3] bg-white px-3 py-1.5 text-xs font-bold font-mono text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#1f2421] mb-1">
                        Method
                      </label>
                      <select
                        value={refundForm.method}
                        onChange={(e) => setRefundForm((prev) => ({ ...prev, method: e.target.value }))}
                        className="w-full rounded-lg border border-[#d6cec3] bg-white px-3 py-1.5 text-xs font-semibold text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                      >
                        <option value="CASH">Cash</option>
                        <option value="BANK_TRANSFER">Bank Transfer</option>
                        <option value="JAZZCASH">JazzCash</option>
                        <option value="EASYPAISA">EasyPaisa</option>
                        <option value="CHEQUE">Cheque</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#1f2421] mb-1">
                        Status
                      </label>
                      <select
                        value={refundForm.status}
                        onChange={(e) =>
                          setRefundForm((prev) => ({
                            ...prev,
                            status: e.target.value as "COMPLETED" | "PENDING",
                          }))
                        }
                        className="w-full rounded-lg border border-[#d6cec3] bg-white px-3 py-1.5 text-xs font-semibold text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                      >
                        <option value="COMPLETED">Completed</option>
                        <option value="PENDING">Pending Refund</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#1f2421] mb-1">
                        Refund Date
                      </label>
                      <input
                        type="date"
                        value={refundForm.refundDate}
                        onChange={(e) =>
                          setRefundForm((prev) => ({ ...prev, refundDate: e.target.value }))
                        }
                        className="w-full select-text rounded-lg border border-[#d6cec3] bg-white px-3 py-1.5 text-xs font-mono text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#1f2421] mb-1">
                        Reference Number
                      </label>
                      <input
                        type="text"
                        value={refundForm.referenceNumber}
                        onChange={(e) =>
                          setRefundForm((prev) => ({ ...prev, referenceNumber: e.target.value }))
                        }
                        placeholder="Optional reference..."
                        className="w-full select-text rounded-lg border border-[#d6cec3] bg-white px-3 py-1.5 text-xs font-mono text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-[#1f2421] mb-1">
                        Reason *
                      </label>
                      <input
                        type="text"
                        required
                        value={refundForm.reason}
                        onChange={(e) => setRefundForm((prev) => ({ ...prev, reason: e.target.value }))}
                        placeholder="Reason for refund..."
                        className="w-full select-text rounded-lg border border-[#d6cec3] bg-white px-3 py-1.5 text-xs text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
                      />
                    </div>
                  </div>

                  <div className="flex justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setRefundModalBooking(null)}
                      className="rounded-lg border border-[#d6cec3] bg-white px-4 py-1.5 text-xs font-semibold text-[#1f2421] hover:bg-[#ebe3d7] transition cursor-pointer"
                    >
                      Close
                    </button>
                    <button
                      type="submit"
                      disabled={createRefundMutation.isPending}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-4 py-1.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      <span>{createRefundMutation.isPending ? "Recording..." : "Record Refund"}</span>
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex items-center justify-between rounded-xl border border-[#e5ded4] bg-[#faf7f2] p-3 text-xs text-[#7a6f60]">
                  <span>All received payments for this booking have already been refunded or marked pending.</span>
                  <button
                    type="button"
                    onClick={() => setRefundModalBooking(null)}
                    className="rounded-lg border border-[#d6cec3] bg-white px-4 py-1.5 text-xs font-semibold text-[#1f2421] hover:bg-[#ebe3d7] transition cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              )}
            </div>
          );
        })()}
      </Modal>
    </div>
  );
}
