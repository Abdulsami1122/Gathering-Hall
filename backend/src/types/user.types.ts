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
  /** Free trial / lifetime access. For staff this is their hall owner's access. */
  trialStartedAt?: Date | null;
  trialEndsAt?: Date | null;
  trialStatus?: "NOT_STARTED" | "ACTIVE" | "EXPIRED";
  trialDaysLeft?: number | null;
  isLifetimeAccess?: boolean;
  /** True when the trial expired and no lifetime access: the account is read-only. */
  accessRestricted?: boolean;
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
  /** Filled by authenticate(): owner (or the staff's owner) is read-only. */
  accessRestricted?: boolean;
}
