import api from "./axios";

export interface CommissionSetting {
  id: string;
  percentage: number;
  updatedBy: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicSupportSettings {
  supportEmail: string;
  supportPhone: string;
  supportWhatsApp: string;
}

export interface SystemSettings extends PublicSupportSettings {
  id?: string;
  platformName: string;
  maintenanceMode: boolean;
  minPasswordLength: number;
  updatedAt?: string;
}

export const settingsApi = {
  async getPublicSupport() {
    return api.get<{ support: PublicSupportSettings }>("/settings/support");
  },

  async getSystemSettings() {
    return api.get<{ settings: SystemSettings }>("/settings/system");
  },

  async sendTestEmail() {
    return api.post<{ to: string }>("/settings/test-email");
  },

  async updateSystemSettings(payload: Partial<SystemSettings>) {
    return api.put<{ settings: SystemSettings; message?: string }>("/settings/system", payload);
  },

  async getCommission() {
    return api.get<{ commission: CommissionSetting }>("/settings/commission");
  },

  async updateCommission(percentage: number, notes?: string) {
    return api.put<{ commission: CommissionSetting; message: string }>("/settings/commission", {
      percentage,
      notes,
    });
  },
};
