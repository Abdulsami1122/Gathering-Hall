import api from "./axios";
import type { StaffPermission } from "@/lib/permissions";

export interface StaffMember {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  isActive: boolean;
  permissions: StaffPermission[];
  ownerId: string;
  createdAt: string;
  updatedAt: string;
}

export const staffApi = {
  async list() {
    return api.get<{ staff: StaffMember[] }>("/staff");
  },

  async create(data: {
    name: string;
    email: string;
    phone?: string;
    password: string;
    permissions: StaffPermission[];
    isActive?: boolean;
  }) {
    return api.post<{ staff: StaffMember }>("/staff", data);
  },

  async update(
    id: string,
    data: {
      name?: string;
      email?: string;
      phone?: string | null;
      permissions?: StaffPermission[];
      isActive?: boolean;
    }
  ) {
    return api.put<{ staff: StaffMember }>(`/staff/${id}`, data);
  },

  async updateStatus(id: string, isActive: boolean) {
    return api.patch<{ staff: StaffMember }>(`/staff/${id}/status`, { isActive });
  },

  async resetPassword(id: string, newPassword: string) {
    return api.patch<{ message: string }>(`/staff/${id}/password`, { newPassword });
  },

  async remove(id: string) {
    return api.delete<{ message: string }>(`/staff/${id}`);
  },
};
