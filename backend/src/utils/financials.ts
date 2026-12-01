export type StandardPaymentStatus =
  | "Unpaid"
  | "Partially Paid"
  | "Fully Paid"
  | "Fully Settled"
  | "Blocked"
  | "Cancelled"
  | "Cleared";

export interface BookingFinancialSummary {
  totalBookingAmount: number;
  totalPaid: number;
  waivedAmount: number;
  remainingBalance: number;
  netAgreedRevenue: number;
  paymentStatus: StandardPaymentStatus;
}

/**
 * Single source of truth for booking financial math:
 * Remaining Balance = Total Booking - Actual Payments - Waived Amount
 */
export function computeBookingFinancials(input: {
  totalAmount: number | string | { toNumber?: () => number } | null | undefined;
  advanceAmount?: number | string | { toNumber?: () => number } | null;
  waivedAmount?: number | string | { toNumber?: () => number } | null;
  status?: string | null;
  payments?: Array<{ amount: number | string | { toNumber?: () => number }; status?: string }>;
}): BookingFinancialSummary {
  const totalBookingAmount = Math.max(0, Number(input.totalAmount || 0));

  let totalPaid = Number(input.advanceAmount || 0);
  if (Array.isArray(input.payments) && input.payments.length > 0) {
    totalPaid = input.payments
      .filter((p) => !p.status || p.status === "COMPLETED")
      .reduce((acc, p) => acc + Number(p.amount || 0), 0);
  }
  totalPaid = Math.max(0, totalPaid);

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
