import api from "./axios";

export interface OwnerPayment {
  id: string;
  ownerId: string;
  ownerName: string;
  amount: number;
  paidOn: string; // YYYY-MM-DD
  note: string | null;
  createdAt: string;
}

export interface OwnerPaymentSummary {
  totalReceived: number;
  thisMonth: number;
  ownersPaid: number;
  paymentsCount: number;
  perOwner: { ownerId: string; ownerName: string; total: number; count: number; lastPaidOn: string }[];
}

export const ownerPaymentApi = {
  async list(params?: { ownerId?: string; limit?: number }) {
    return api.get<{ payments: OwnerPayment[] }>("/owner-payments", { params });
  },
  async summary() {
    return api.get<{ summary: OwnerPaymentSummary }>("/owner-payments/summary");
  },
  async create(data: { ownerId: string; amount: number; paidOn?: string; note?: string }) {
    return api.post<{ payment: OwnerPayment }>("/owner-payments", data);
  },
  async remove(id: string) {
    return api.delete(`/owner-payments/${id}`);
  },
};

export const formatPKR = (n: number) => {
  const v = Number(n || 0);
  return `PKR ${v.toLocaleString(undefined, {
    minimumFractionDigits: Number.isInteger(v) ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
};

/** "2026-01-15" -> "15 Jan 2026" without timezone drift. */
export function formatPaidOn(ymd: string): string {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}
