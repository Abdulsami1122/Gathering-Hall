import api from "./axios";
import { getRefreshToken } from "@/lib/session";

export interface User {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: "SUPER_ADMIN" | "HALL_OWNER" | "STAFF";
  status: "PENDING" | "APPROVED" | "REJECTED" | "BLOCKED";
  isStaff?: boolean;
  ownerId?: string | null;
  permissions?: string[];
  isActive?: boolean;
  hallId?: string | null;
  hallName?: string | null;
  /** Free trial / lifetime access (for staff: their hall owner's). Dates are ISO strings. */
  trialStartedAt?: string | null;
  trialEndsAt?: string | null;
  trialStatus?: "NOT_STARTED" | "ACTIVE" | "EXPIRED";
  trialDaysLeft?: number | null;
  isLifetimeAccess?: boolean;
  /** Trial expired and no lifetime access: the account is read-only. */
  accessRestricted?: boolean;
  createdAt: string;
}

export const authApi = {
  async register(data: { name: string; hallName: string; email: string; phone: string; password: string; trial?: boolean }) {
    return api.post<{ user: User; message: string }>("/auth/register", data);
  },

  async login(data: { email: string; password: string }) {
    return api.post<{ user: User; token: string; refreshToken: string }>("/auth/login", data);
  },

  async me() {
    return api.get<{ user: User }>("/auth/me");
  },

  async logout() {
    return api.post("/auth/logout", { refreshToken: getRefreshToken() ?? undefined });
  },

  async changePassword(data: { currentPassword: string; newPassword: string }) {
    return api.put<null>("/auth/password", data);
  },

  async updateProfile(data: { name?: string; phone?: string }) {
    return api.put<{ user: User }>("/auth/profile", data);
  },
};
