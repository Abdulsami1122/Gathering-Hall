import { OwnerStatus, Role } from "@prisma/client";

export { Role, OwnerStatus };

export type AppRole = "SUPER_ADMIN" | "HALL_OWNER" | "STAFF";

export interface UserDTO {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: AppRole;
  status: OwnerStatus;
  isStaff?: boolean;
  ownerId?: string | null;
  permissions: string[];
  isActive?: boolean;
  hallId?: string | null;
  hallName?: string | null;
  createdAt: Date;
  updatedAt: Date;
}

export interface AuthPayload {
  userId: string;
  email: string;
  role: AppRole;
  name: string;
  status: OwnerStatus;
  isStaff?: boolean;
  ownerId?: string | null;
  permissions?: string[];
}
