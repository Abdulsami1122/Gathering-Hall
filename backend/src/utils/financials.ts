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

export interface RefundSummaryInput {
  amount: number | string | { toNumber?: () => number };
  status?: string | null;
}

export interface BookingFinancialSummary {
  totalBookingAmount: number;
  totalPaid: number;
  waivedAmount: number;
  remainingBalance: number;
  netAgreedRevenue: number;
  totalRefunded: number;
  pendingRefundAmount: number;
  netRetainedAmount: number;
  refundableBalance: number;
  refundStatus: RefundStatusLabel;
  paymentStatus: StandardPaymentStatus;
}

export function computeRefundStatus(params: {
  totalReceived: number;
  totalRefunded: number;
  pendingRefundAmount: number;
}): RefundStatusLabel {
  const { totalReceived, totalRefunded, pendingRefundAmount } = params;
  if (totalReceived > 0 && totalRefunded >= totalReceived) {
    return "Fully Refunded";
  }
  if (totalRefunded > 0) {
    return "Partially Refunded";
  }
  if (pendingRefundAmount > 0) {
    return "Pending Refund";
  }
  return "No Refund";
}

/**
 * Single source of truth for booking financial math:
 * Remaining Balance = Total Booking - Actual Payments - Waived Amount
 * Net Retained Amount = Actual Payments Received - Completed Refunds
 */
export function computeBookingFinancials(input: {
  totalAmount: number | string | { toNumber?: () => number } | null | undefined;
  advanceAmount?: number | string | { toNumber?: () => number } | null;
  waivedAmount?: number | string | { toNumber?: () => number } | null;
  status?: string | null;
  payments?: Array<{ amount: number | string | { toNumber?: () => number }; status?: string }>;
  refunds?: RefundSummaryInput[];
}): BookingFinancialSummary {
  const totalBookingAmount = Math.max(0, Number(input.totalAmount || 0));

  let totalPaid = Number(input.advanceAmount || 0);
  if (Array.isArray(input.payments) && input.payments.length > 0) {
    totalPaid = input.payments
      .filter((p) => !p.status || p.status === "COMPLETED")
      .reduce((acc, p) => acc + Number(p.amount || 0), 0);
  }
  totalPaid = Math.max(0, totalPaid);

  const refundsList = Array.isArray(input.refunds) ? input.refunds : [];
  const totalRefunded = Math.max(
    0,
    refundsList
      .filter((r) => (r.status || "COMPLETED").toUpperCase() === "COMPLETED")
      .reduce((acc, r) => acc + Number(r.amount || 0), 0)
  );
  const pendingRefundAmount = Math.max(
    0,
    refundsList
      .filter((r) => (r.status || "").toUpperCase() === "PENDING")
      .reduce((acc, r) => acc + Number(r.amount || 0), 0)
  );

  const netRetainedAmount = Math.max(0, totalPaid - totalRefunded);
  const refundableBalance = Math.max(0, totalPaid - totalRefunded - pendingRefundAmount);
  const refundStatus = computeRefundStatus({
    totalReceived: totalPaid,
    totalRefunded,
    pendingRefundAmount,
  });

  const waivedAmount = Math.max(0, Number(input.waivedAmount || 0));
  const remainingBalance = Math.max(0, totalBookingAmount - totalPaid - waivedAmount);
  const netAgreedRevenue = Math.max(0, totalBookingAmount - waivedAmount);

  const statusUpper = (input.status || "").toUpperCase();
  let paymentStatus: StandardPaymentStatus;

  if (statusUpper === "BLOCKED") {
    paymentStatus = "Blocked";
  } else if (statusUpper === "CANCELLED") {
    paymentStatus = "Cancelled";
  } else if (totalBookingAmount <= 0) {
    paymentStatus = "Cleared";
  } else if (remainingBalance <= 0) {
    // Fully Paid = customer paid entire booking; Fully Settled = cleared with waiver/discount
    paymentStatus = waivedAmount > 0 ? "Fully Settled" : "Fully Paid";
  } else if (totalPaid > 0) {
    paymentStatus = "Partially Paid";
  } else {
    paymentStatus = "Unpaid";
  }

  return {
    totalBookingAmount,
    totalPaid,
    waivedAmount,
    remainingBalance,
    netAgreedRevenue,
    totalRefunded,
    pendingRefundAmount,
    netRetainedAmount,
    refundableBalance,
    refundStatus,
    paymentStatus,
  };
}

/**
 * Account-level settlement status for customer ledgers:
 * Remaining Balance = Total Booking - Total Paid - Total Waived
 */
export function computeAccountStatus(params: {
  totalBookingAmount: number;
  totalPaid: number;
  totalWaived: number;
  remainingBalance: number;
}): StandardPaymentStatus {
  const { totalBookingAmount, totalPaid, totalWaived, remainingBalance } = params;
  if (totalBookingAmount <= 0) return "Cleared";
  if (remainingBalance <= 0) {
    return totalWaived > 0 ? "Fully Settled" : "Fully Paid";
  }
  if (totalPaid > 0) return "Partially Paid";
  return "Unpaid";
}
