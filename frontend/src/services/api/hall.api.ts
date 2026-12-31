import api from "./axios";

export interface Hall {
  id: string;
  ownerId: string;
  name: string;
  city: string;
  area: string;
  address: string;
  capacity: number;
  priceWeekday: number;
  priceWeekend: number;
  amenities: string[];
  description: string | null;
  images: string[];
  status: "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED";
  createdAt: string;
  owner?: { id: string; name: string; email: string; phone: string | null };
  _count?: { bookings: number };
}

export const hallApi = {
  async getAll(params?: { search?: string; city?: string; status?: string; ownerId?: string; page?: number; limit?: number }) {
    return api.get<{ halls: Hall[]; pagination: { total: number; page: number; totalPages: number } }>(
      "/halls",
      { params }
    );
  },

  async getById(id: string) {
    return api.get<{ hall: Hall }>(`/halls/${id}`);
  },

  async create(data: Partial<Hall> & { ownerId?: string }) {
    return api.post<{ hall: Hall }>("/halls", data);
  },

  async update(id: string, data: Partial<Hall> & { ownerId?: string }) {
    return api.put<{ hall: Hall }>(`/halls/${id}`, data);
  },

  async updateStatus(id: string, status: "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED") {
    return api.patch<{ hall: Hall }>(`/halls/${id}/status`, { status });
  },

  async delete(id: string) {
    return api.delete(`/halls/${id}`);
  },
};

/** Query keys that cache the owner's hall list; refresh them after a hall is created. */
export const HALL_QUERY_KEYS = ["owner-halls-dropdown", "owner-halls-calendar", "owner-hall-single", "hall-availability"];

/**
 * A new owner has no hall record until they save Settings > Hall Profile, but bookings and blocked
 * dates must belong to a hall. This returns the owner's hall id, creating a default one (named
 * after their hall brand) the first time it is needed. Same defaults as the Hall Profile form.
 */
export async function ensureOwnerHall(hallName: string): Promise<string> {
  const res = (await hallApi.getAll()) as { halls?: Hall[] };
  const existing = res?.halls?.[0];
  if (existing?.id) return existing.id;
  const created = (await hallApi.create({
    name: hallName.trim() || "My Hall",
    city: "Peshawar",
    area: "Not specified",
    address: "Main Venue Address",
    capacity: 500,
    priceWeekday: 150000,
    priceWeekend: 180000,
  })) as { hall: Hall };
  return created.hall.id;
}
