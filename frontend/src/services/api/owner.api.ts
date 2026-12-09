import api from "./axios";
import { User } from "./auth.api";

export interface OwnerWithStats extends User {
  hallsCount: number;
  bookingsCount: number;
  createdAt: string;
  lastLoginAt?: string | null;
  isNew?: boolean;
  isRecentlyActive?: boolean;
  hallName?: string | null;
  trialStartedAt?: string | null;
  trialDurationDays?: number;
  trialStatus?: "NOT_STARTED" | "ACTIVE" | "EXPIRED";
  trialDaysLeft?: number | null;
  isLifetimeAccess?: boolean;
  subscriptionStatus?: "ACTIVATED" | "NOT_ACTIVATED";
  accessRestricted?: boolean;
  lifetimeGrantedAt?: string | null;
  lifetimeGrantedBy?: string | null;
  lifetimeNotes?: string | null;
  _count?: { halls: number; bookings: number };
}

export type Owner = OwnerWithStats;

export interface OwnerAccessState {
  id: string;
  name: string;
  isLifetimeAccess: boolean;
  subscriptionStatus: "ACTIVATED" | "NOT_ACTIVATED";
  trialStatus: "NOT_STARTED" | "ACTIVE" | "EXPIRED";
  accessRestricted: boolean;
}

export interface DeletedOwner {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  createdAt: string;
  deletedAt: string;
  hallsCount: number;
  bookingsCount: number;
}

export interface OwnerAccessSummary {
  total: number;
  active: number;
  blocked: number;
  other: number;
  newSignups: number;
  recentlyActive: number;
  inactive: number;
}

export const ownerApi = {
  async getSummary() {
    return api.get<{ summary: OwnerAccessSummary }>("/owners/summary");
  },

  async getAll(params?: { search?: string; status?: string; newOnly?: boolean; page?: number; limit?: number }) {
    return api.get<{ owners: Owner[]; pagination: { total: number; page: number; totalPages: number } }>(
      "/owners",
      { params }
    );
  },

  async getById(id: string) {
    return api.get<{
      owner: User & {
        halls: any[];
        financials: {
          totalBookings: number;
          totalRevenue: number;
          totalAdvance: number;
          totalRemaining: number;
          totalCommission: number;
          ownerNet: number;
        };
      };
    }>(`/owners/${id}`);
  },

  async getHalls(id: string) {
    const res = await api.get<{
      owner: User & { halls: any[] };
    }>(`/owners/${id}`);
    return { halls: res?.owner?.halls || [] };
  },

  async create(data: { name: string; email: string; phone: string; password: string; status?: string }) {
    return api.post<{ owner: User }>("/owners", data);
  },

  async update(id: string, data: Partial<{ name: string; email: string; phone: string; status: string }>) {
    return api.put<{ owner: User }>(`/owners/${id}`, data);
  },

  async updateStatus(id: string, status: "PENDING" | "APPROVED" | "REJECTED" | "BLOCKED") {
    return api.patch<{ owner: User }>(`/owners/${id}/status`, { status });
  },

  async resetPassword(id: string, newPassword: string) {
    return api.post<{ success: boolean; message: string }>(`/owners/${id}/reset-password`, { newPassword });
  },

  async setLifetimeAccess(id: string, enabled: boolean, notes?: string) {
    return api.patch<{ owner: OwnerAccessState }>(`/owners/${id}/lifetime-access`, { enabled, notes });
  },

  async remove(id: string) {
    return api.delete(`/owners/${id}`);
  },

  async getRecycleBin() {
    return api.get<{ owners: DeletedOwner[] }>("/owners/recycle-bin");
  },

  async restore(id: string) {
    return api.post(`/owners/${id}/restore`);
  },

  async purge(id: string) {
    return api.delete(`/owners/${id}/permanent`);
  },
};
