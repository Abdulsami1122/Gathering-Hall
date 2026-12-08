import api from "./axios";

export type BillingCycle = "MONTHLY" | "YEARLY" | "ONE_TIME";

export interface Plan {
  id: string;
  name: string;
  billingCycle: BillingCycle;
  price: number;
  description: string | null;
  features: string[];
  isActive: boolean;
  isPopular: boolean;
  sortOrder: number;
  tagline: string | null;
  whatsappNumber: string | null;
  isCustomPrice: boolean;
  showTrial: boolean;
  createdAt: string;
  updatedAt: string;
}

export type PlanInput = {
  name: string;
  billingCycle: BillingCycle;
  price: number;
  description?: string | null;
  features?: string[];
  isActive?: boolean;
  isPopular?: boolean;
  sortOrder?: number;
  tagline?: string | null;
  whatsappNumber?: string | null;
  isCustomPrice?: boolean;
  showTrial?: boolean;
};

export const CYCLE_LABEL: Record<BillingCycle, string> = {
  MONTHLY: "Monthly",
  YEARLY: "Yearly",
  ONE_TIME: "One-time",
};

export const CYCLE_SUFFIX: Record<BillingCycle, string> = {
  MONTHLY: "/ month",
  YEARLY: "/ year",
  ONE_TIME: "one-time",
};

export const formatPlanPrice = (n: number) =>
  `PKR ${Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 })}`;

export const planApi = {
  async listPublic() {
    return api.get<{ plans: Plan[] }>("/plans");
  },
  async listAll() {
    return api.get<{ plans: Plan[] }>("/plans/all");
  },
  async create(data: PlanInput) {
    return api.post<{ plan: Plan }>("/plans", data);
  },
  async update(id: string, data: Partial<PlanInput>) {
    return api.put<{ plan: Plan }>(`/plans/${id}`, data);
  },
  async remove(id: string) {
    return api.delete(`/plans/${id}`);
  },
};
