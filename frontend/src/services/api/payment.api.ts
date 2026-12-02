import api from "./axios";

export interface Payment {
  id: string;
  receiptNumber?: string;
  bookingId: string;
  amount: number | string;
  paymentMethod?: "CASH" | "BANK_TRANSFER" | "ONLINE" | "CHEQUE" | "CARD" | "OTHER" | "JAZZCASH" | "EASYPAISA";
  method?: string;
  status?: string;
  transactionReference?: string | null;
  reference?: string | null;
  paymentDate?: string;
  notes?: string | null;
  createdAt: string;
  booking?: {
    id: string;
    bookingNumber: string;
    customerName: string;
    customerPhone?: string;
    eventDate: string;
    totalAmount?: number | string;
    advanceAmount?: number | string;
    waivedAmount?: number | string;
    waiveReason?: string | null;
    waivedAt?: string | null;
    remainingAmount?: number | string;
    status?: string;
    notes?: string | null;
    hall?: { id: string; name: string; city?: string };
  };
}

export interface WaiverRecord {
  id: string;
  bookingId: string;
  bookingNumber: string;
  customerName: string;
  customerPhone?: string;
  eventDate: string;
  hallName: string;
  ownerName: string;
  amount: number;
  reason: string;
  waivedAt: string;
  totalBookingAmount: number;
  totalPaid: number;
  remainingAmount: number;
}

export interface RefundRecord {
  id: string;
  refundNumber: string;
  bookingId: string;
  amount: number;
  refundDate: string;
  method: string;
  referenceNumber?: string | null;
  reason: string;
  status: "PENDING" | "COMPLETED";
  processedBy: string;
  notes?: string | null;
  createdAt: string;
  bookingNumber?: string;
  customerName?: string;
  customerPhone?: string;
  eventDate?: string;
  hallName?: string;
  totalBookingAmount?: number;
  totalReceived?: number;
}

export const paymentApi = {
  async getAll(params?: { bookingId?: string; startDate?: string; endDate?: string; page?: number; limit?: number }) {
    return api.get<{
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
    }>("/payments", { params });
  },

  async getRefunds(params?: { bookingId?: string; startDate?: string; endDate?: string }) {
    return api.get<{
      refunds: RefundRecord[];
      totals: {
        totalRefundedCompleted: number;
        totalRefundedPending: number;
        refundsCount: number;
      };
    }>("/payments/refunds", { params });
  },

  async createRefund(data: {
    bookingId: string;
    amount: number;
    method: string;
    refundDate?: string | null;
    referenceNumber?: string | null;
    reason: string;
    status?: "PENDING" | "COMPLETED";
    notes?: string | null;
  }) {
    return api.post<{ refund: RefundRecord }>("/payments/refunds", data);
  },

  async completeRefund(
    refundId: string,
    data?: { refundDate?: string | null; referenceNumber?: string | null }
  ) {
    return api.patch<{ refund: RefundRecord }>(`/payments/refunds/${refundId}/complete`, data || {});
  },

  async addPayment(data: {
    bookingId: string;
    amount: number;
    paymentMethod?: "CASH" | "BANK_TRANSFER" | "ONLINE" | "CHEQUE" | "CARD" | "OTHER" | "JAZZCASH" | "EASYPAISA";
    method?: string;
    transactionReference?: string | null;
    reference?: string | null;
    paymentDate?: string | null;
    notes?: string | null;
  }) {
    // Map payment methods to backend enum if necessary
    let backendMethod = data.method || data.paymentMethod || "CASH";
    let extraRef = data.transactionReference || data.reference || null;

    if (backendMethod === "JAZZCASH") {
      backendMethod = "CARD";
      if (!extraRef) extraRef = "JazzCash";
      else extraRef = `JazzCash: ${extraRef}`;
    } else if (backendMethod === "EASYPAISA") {
      backendMethod = "CARD";
      if (!extraRef) extraRef = "EasyPaisa";
      else extraRef = `EasyPaisa: ${extraRef}`;
    } else if (backendMethod === "ONLINE") {
      backendMethod = "CARD";
    }

    return api.post<{ payment: Payment; booking: any }>("/payments", {
      bookingId: data.bookingId,
      amount: data.amount,
      method: backendMethod,
      transactionReference: extraRef,
      notes: data.notes,
      paymentDate: data.paymentDate,
    });
  },

  async refund(id: string, reason?: string) {
    return api.post<{ payment: Payment; booking: any }>(`/payments/${id}/refund`, { reason });
  },

  async waiveRemaining(data: { bookingId: string; amount?: number; reason: string }) {
    return api.post<{ booking: any }>("/payments/waive", data);
  },
};
