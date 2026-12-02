import api from "./axios";

export interface Booking {
  id: string;
  bookingNumber: string;
  hallId: string;
  customerId: string;
  customerName: string;
  customerPhone: string;
  eventDate: string;
  eventType: "BARAT" | "WALIMA" | "MEHNDI" | "OTHER";
  status: "HOLD" | "CONFIRMED" | "CANCELLED" | "BLOCKED" | "EXPIRED";
  totalAmount: number;
  totalBookingAmount?: number;
  totalPaid?: number;
  advanceAmount: number;
  waivedAmount?: number;
  remainingAmount: number;
  netAgreedRevenue?: number;
  totalRefunded?: number;
  pendingRefundAmount?: number;
  netRetainedAmount?: number;
  refundableBalance?: number;
  refundStatus?: "No Refund" | "Pending Refund" | "Partially Refunded" | "Fully Refunded";
  cancellationReason?: string | null;
  cancelledAt?: string | null;
  paymentStatus?: string;
  waiveReason?: string | null;
  waivedAt?: string | null;
  holdExpiresAt: string | null;
  commissionRate: number;
  commissionAmount: number;
  session?: "DAY" | "NIGHT";
  notes: string | null;
  isDeleted?: boolean;
  deletedAt?: string | null;
  createdAt: string;
  hall?: { id: string; name: string; city: string; owner?: { id: string; name: string; phone: string | null } };
  customer?: any;
  payments?: any[];
  refunds?: any[];
  history?: any[];
}

export interface CalendarAvailabilityEvent {
  id: string;
  realId?: string;
  title: string;
  start: string;
  end: string;
  status: "HOLD" | "CONFIRMED" | "BLOCKED" | "AVAILABLE";
  session?: "DAY" | "NIGHT";
  color: "GREEN" | "RED" | "YELLOW" | "BLACK";
  bookingNumber?: string;
  customerName?: string;
  customerPhone?: string;
  totalAmount?: number;
  advanceAmount?: number;
  waivedAmount?: number;
  waiveReason?: string | null;
  waivedAt?: string | null;
  remainingAmount?: number;
  holdExpiresAt?: string;
  reason?: string;
  notes?: string | null;
  hallId?: string;
  hallName?: string;
}

export const bookingApi = {
  async getAll(params?: {
    hallId?: string;
    ownerId?: string;
    status?: string;
    search?: string;
    eventDate?: string;
    startDate?: string;
    endDate?: string;
    createdStartDate?: string;
    createdEndDate?: string;
    page?: number;
    limit?: number;
  }) {
    return api.get<{ bookings: Booking[]; pagination: { total: number; page: number; totalPages: number } }>(
      "/bookings",
      { params }
    );
  },

  async getById(id: string) {
    return api.get<{ booking: Booking }>(`/bookings/${id}`);
  },

  async create(data: {
    hallId: string;
    customerName: string;
    customerPhone: string;
    customerEmail?: string | null;
    customerAddress?: string | null;
    eventDate: string;
    eventType?: string;
    status?: "HOLD" | "CONFIRMED";
    totalAmount: number;
    advanceAmount?: number;
    holdHours?: number;
    session?: "DAY" | "NIGHT";
    notes?: string | null;
  }) {
    return api.post<{ booking: Booking }>("/bookings", data);
  },

  async confirm(id: string, data?: { advanceAmount?: number; notes?: string | null }) {
    return api.patch<{ booking: Booking }>(`/bookings/${id}/confirm`, data || {});
  },

  async update(
    id: string,
    data: {
      eventDate?: string;
      session?: "DAY" | "NIGHT";
      eventType?: string;
      totalAmount?: number;
      customerName?: string;
      customerPhone?: string;
      customerEmail?: string | null;
      customerAddress?: string | null;
      notes?: string | null;
      confirmFinancialChange?: boolean;
      confirmFullyPaidEdit?: boolean;
    }
  ) {
    return api.put<{ booking: Booking }>(`/bookings/${id}`, data);
  },

  async cancel(
    id: string,
    payload:
      | string
      | {
          reason: string;
          confirmed: boolean;
          refund?: {
            amount: number;
            method: string;
            refundDate?: string | null;
            referenceNumber?: string | null;
            status?: "PENDING" | "COMPLETED";
            notes?: string | null;
          };
        }
  ) {
    const body =
      typeof payload === "string" ? { reason: payload, confirmed: true } : payload;
    return api.patch<{ booking: Booking; refund?: any }>(`/bookings/${id}/cancel`, body);
  },

  async extendHold(id: string, additionalHours: number = 24) {
    return api.patch<{ booking: Booking }>(`/bookings/${id}/hold`, { additionalHours });
  },

  async blockDate(data: { hallId: string; date: string; reason: string; session?: "DAY" | "NIGHT" | "BOTH" }) {
    return api.post<{ blocked: any }>("/bookings/block-date", data);
  },

  async unblockDate(id: string) {
    return api.delete(`/bookings/block-date/${id}`);
  },

  async getAvailability(hallId: string, year?: number, month?: number) {
    return api.get<{
      hall: { id: string; name: string; city: string };
      events: CalendarAvailabilityEvent[];
    }>("/bookings/availability", {
      params: { hallId, year, month },
    });
  },

  async moveToRecycleBin(id: string) {
    return api.delete<{ booking: Booking }>(`/bookings/${id}`);
  },

  async getRecycleBin() {
    return api.get<{ bookings: Booking[] }>("/bookings/recycle-bin");
  },

  async restoreFromRecycleBin(id: string) {
    return api.post<{ booking: Booking }>(`/bookings/${id}/restore`);
  },

  async permanentlyDelete(id: string) {
    return api.delete(`/bookings/${id}/permanent`);
  },

  async emptyRecycleBin() {
    return api.delete<{ count: number; message: string }>("/bookings/recycle-bin/empty");
  },
};
