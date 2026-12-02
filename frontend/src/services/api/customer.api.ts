import api from "./axios";

export interface Customer {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  cnic?: string | null;
  address: string | null;
  referenceName?: string | null;
  referencePhone?: string | null;
  notes?: string | null;
  createdAt: string;
  totalBookingsCount?: number;
  totalGrossAmount?: number;
  totalWaived?: number;
  totalBookingsAmount?: number;
  totalNetAgreedAmount?: number;
  totalAdvancePaid?: number;
  totalPaid?: number;
  totalRefunded?: number;
  pendingRefundAmount?: number;
  netRetainedAmount?: number;
  totalRemaining?: number;
  accountStatus?: string;
  _count?: { bookings: number };
  bookings?: any[];
}

export interface CustomerWaiverEntry {
  id: string;
  bookingId: string;
  bookingNumber: string;
  eventDate: string;
  hallName: string;
  ownerName: string;
  amount: number;
  reason: string;
  waivedAt: string;
}

export interface CustomerLedger {
  customer: Customer;
  totalBilled: number;
  totalPaid: number;
  remainingBalance: number;
  bookingsCount?: number;
  bookings: any[];
  waivers?: CustomerWaiverEntry[];
  payments?: any[];
  refunds?: any[];
  ledger?: {
    totalGrossBilled?: number;
    totalWaived?: number;
    totalBilled: number;
    totalNetAgreed?: number;
    totalPaid: number;
    totalRefunded?: number;
    pendingRefundAmount?: number;
    netRetainedAmount?: number;
    totalRemaining: number;
    accountStatus?: string;
    bookingsCount: number;
  };
}

export const customerApi = {
  async getAll(params?: { search?: string; startDate?: string; endDate?: string; page?: number; limit?: number }) {
    return api.get<{ customers: Customer[]; pagination: { total: number; page: number; totalPages: number } }>(
      "/customers",
      { params }
    );
  },

  async getById(id: string) {
    return api.get<{ customer: Customer }>(`/customers/${id}`);
  },

  async getBookings(id: string) {
    return api.get<{ customer: Customer; bookings: any[] }>(`/customers/${id}/bookings`);
  },

  async getLedger(id: string, params?: { startDate?: string; endDate?: string }) {
    return api.get<CustomerLedger>(`/customers/${id}/ledger`, { params });
  },

  async delete(id: string) {
    return api.delete(`/customers/${id}`);
  },

  async cleanupInactive() {
    return api.delete<{ count: number }>("/customers/cleanup/inactive");
  },
};
