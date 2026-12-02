import { AppRole } from "../types/user.types.js";

export const STAFF_PERMISSIONS = {
  DASHBOARD_ACCESS: "DASHBOARD_ACCESS",
  MANAGE_BOOKINGS: "MANAGE_BOOKINGS",
  MANAGE_CALENDAR: "MANAGE_CALENDAR",
  MANAGE_PAYMENTS: "MANAGE_PAYMENTS",
  VIEW_PAYMENT_HISTORY: "VIEW_PAYMENT_HISTORY",
  VIEW_REPORTS: "VIEW_REPORTS",
  MANAGE_HALL_SETTINGS: "MANAGE_HALL_SETTINGS",
  MANAGE_STAFF: "MANAGE_STAFF",
} as const;

export type StaffPermission = (typeof STAFF_PERMISSIONS)[keyof typeof STAFF_PERMISSIONS];

export const ALL_STAFF_PERMISSIONS: StaffPermission[] = Object.values(STAFF_PERMISSIONS);

export function sanitizePermissions(input?: unknown): StaffPermission[] {
  if (!Array.isArray(input)) return [];
  const validSet = new Set<string>(ALL_STAFF_PERMISSIONS);
  const unique = new Set<StaffPermission>();
  for (const item of input) {
    if (typeof item === "string" && validSet.has(item)) {
      unique.add(item as StaffPermission);
    }
  }
  return Array.from(unique);
}

export function isOwnerOrStaff(user?: { role: AppRole } | null): boolean {
  return Boolean(user && (user.role === "HALL_OWNER" || user.role === "STAFF"));
}

export function getEffectiveOwnerId(user: {
  userId: string;
  role: AppRole;
  ownerId?: string | null;
}): string {
  if (user.role === "STAFF" && user.ownerId) {
    return user.ownerId;
  }
  return user.userId;
}

export function hasPermission(
  user: { role: AppRole; permissions?: string[] | null } | null | undefined,
  required: StaffPermission | StaffPermission[]
): boolean {
  if (!user) return false;
  if (user.role === "SUPER_ADMIN" || user.role === "HALL_OWNER") {
    return true;
  }
  if (user.role !== "STAFF") {
    return false;
  }
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  const requiredList = Array.isArray(required) ? required : [required];
  return requiredList.some((perm) => perms.includes(perm));
}
