export type StandardPaymentStatus =
  | "Unpaid"
  | "Partially Paid"
  | "Fully Paid"
  | "Fully Settled"
  | "Blocked"
  | "Cancelled"
  | "Cleared";

export function computeBookingFinancials(input: {
  totalAmount?: number | string | null;
  totalBookingAmount?: number | string | null;
  totalPaid?: number | string | null;
  advanceAmount?: number | string | null;
  waivedAmount?: number | string | null;
  status?: string | null;
  paymentStatus?: string | null;
  payments?: Array<{ amount: number | string; status?: string }>;
}) {
  const totalBooking = Math.max(0, Number(input.totalBookingAmount ?? input.totalAmount ?? 0));

  let paid = Number(input.totalPaid ?? input.advanceAmount ?? 0);
  if (Array.isArray(input.payments) && input.payments.length > 0 && input.totalPaid === undefined) {
    paid = input.payments
      .filter((p) => !p.status || p.status === "COMPLETED")
      .reduce((acc, p) => acc + Number(p.amount || 0), 0);
  }
  paid = Math.max(0, paid);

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
