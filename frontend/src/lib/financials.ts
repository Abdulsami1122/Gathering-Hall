export type StandardPaymentStatus =
  | "Unpaid"
  | "Partially Paid"
  | "Fully Paid"
  | "Fully Settled"
  | "Blocked"
  | "Cancelled"
  | "Cleared";

export type RefundStatusLabel =
  | "No Refund"
  | "Pending Refund"
  | "Partially Refunded"
  | "Fully Refunded";

export function computeRefundStatus(params: {
  totalReceived: number;
  totalRefunded: number;
  pendingRefundAmount: number;
}): RefundStatusLabel {
  const { totalReceived, totalRefunded, pendingRefundAmount } = params;
  if (totalReceived > 0 && totalRefunded >= totalReceived) return "Fully Refunded";
  if (totalRefunded > 0) return "Partially Refunded";
  if (pendingRefundAmount > 0) return "Pending Refund";
  return "No Refund";
}

export function computeBookingFinancials(input: {
  totalAmount?: number | string | null;
  totalBookingAmount?: number | string | null;
  totalPaid?: number | string | null;
  advanceAmount?: number | string | null;
  waivedAmount?: number | string | null;
  totalRefunded?: number | string | null;
  pendingRefundAmount?: number | string | null;
  status?: string | null;
  paymentStatus?: string | null;
  payments?: Array<{ amount: number | string; status?: string }>;
  refunds?: Array<{ amount: number | string; status?: string }>;
}) {
  const totalBooking = Math.max(0, Number(input.totalBookingAmount ?? input.totalAmount ?? 0));

  let paid = Number(input.totalPaid ?? input.advanceAmount ?? 0);
  if (Array.isArray(input.payments) && input.payments.length > 0 && input.totalPaid === undefined) {
    paid = input.payments
      .filter((p) => !p.status || p.status === "COMPLETED")
      .reduce((acc, p) => acc + Number(p.amount || 0), 0);
  }
  paid = Math.max(0, paid);

  let totalRefunded = Number(input.totalRefunded ?? 0);
  let pendingRefundAmount = Number(input.pendingRefundAmount ?? 0);
  if (Array.isArray(input.refunds)) {
    if (input.totalRefunded === undefined) {
      totalRefunded = input.refunds
        .filter((r) => (r.status || "COMPLETED").toUpperCase() === "COMPLETED")
        .reduce((acc, r) => acc + Number(r.amount || 0), 0);
    }
    if (input.pendingRefundAmount === undefined) {
      pendingRefundAmount = input.refunds
        .filter((r) => (r.status || "").toUpperCase() === "PENDING")
        .reduce((acc, r) => acc + Number(r.amount || 0), 0);
    }
  }
  totalRefunded = Math.max(0, totalRefunded);
  pendingRefundAmount = Math.max(0, pendingRefundAmount);

  const netRetainedAmount = Math.max(0, paid - totalRefunded);
  const refundableBalance = Math.max(0, paid - totalRefunded - pendingRefundAmount);
  const refundStatus = computeRefundStatus({
    totalReceived: paid,
    totalRefunded,
    pendingRefundAmount,
  });

  const waived = Math.max(0, Number(input.waivedAmount || 0));
  // Remaining Balance = Total Booking - Actual Payments - Waived Amount
  const remaining = Math.max(0, totalBooking - paid - waived);
  const netAgreed = Math.max(0, totalBooking - waived);

  const statusUpper = (input.status || "").toUpperCase();
  let paymentStatus: StandardPaymentStatus;
  if (statusUpper === "BLOCKED") {
    paymentStatus = "Blocked";
  } else if (statusUpper === "CANCELLED") {
    paymentStatus = "Cancelled";
  } else if (totalBooking <= 0) {
    paymentStatus = "Cleared";
  } else if (remaining <= 0) {
    paymentStatus = waived > 0 ? "Fully Settled" : "Fully Paid";
  } else if (paid > 0) {
    paymentStatus = "Partially Paid";
  } else {
    paymentStatus = "Unpaid";
  }

  return {
    totalBooking,
    paid,
    waived,
    remaining,
    netAgreed,
    totalRefunded,
    pendingRefundAmount,
    netRetainedAmount,
    refundableBalance,
    refundStatus,
    paymentStatus,
  };
}

export function computeAccountStatus(params: {
  totalBooking: number;
  paid: number;
  waived: number;
  remaining: number;
}): StandardPaymentStatus {
  const { totalBooking, paid, waived, remaining } = params;
  if (totalBooking <= 0) return "Cleared";
  if (remaining <= 0) return waived > 0 ? "Fully Settled" : "Fully Paid";
  if (paid > 0) return "Partially Paid";
  return "Unpaid";
}
