import type { User } from "@/services/api/auth.api";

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

export const PERMISSION_DEFINITIONS: {
  key: StaffPermission;
  label: string;
  description: string;
}[] = [
  {
    key: STAFF_PERMISSIONS.DASHBOARD_ACCESS,
    label: "Dashboard Access",
    description: "View Overview Dashboard summary, daily bookings, and monthly income chart",
  },
  {
    key: STAFF_PERMISSIONS.MANAGE_BOOKINGS,
    label: "View/Create/Edit/Delete Bookings",
    description: "Access bookings & customer ledger, create, edit, cancel, or delete reservations",
  },
  {
    key: STAFF_PERMISSIONS.MANAGE_CALENDAR,
    label: "View Calendar & Manage Availability",
    description: "View Availability Calendar and block or unblock session dates",
  },
  {
    key: STAFF_PERMISSIONS.MANAGE_PAYMENTS,
    label: "View Payments & Receive Payments",
    description: "Access Payments page, receive installments, waive balances, and handle refunds",
  },
  {
    key: STAFF_PERMISSIONS.VIEW_PAYMENT_HISTORY,
    label: "View Payment History & Download Receipts",
    description: "View payment history logs, export CSV records, and print/download payment slips",
  },
  {
    key: STAFF_PERMISSIONS.VIEW_REPORTS,
    label: "View Financial Reports",
    description: "Access Income & Financial Reports, charts, and CSV exports",
  },
  {
    key: STAFF_PERMISSIONS.MANAGE_HALL_SETTINGS,
    label: "Manage Hall Settings",
    description: "Update hall profile, logo, Day/Night session timings, and notifications",
  },
  {
    key: STAFF_PERMISSIONS.MANAGE_STAFF,
    label: "Manage Staff Users & Permissions",
    description: "Create, edit, activate/deactivate, reset passwords, and remove other staff users",
  },
];

export const ALL_STAFF_PERMISSION_KEYS: StaffPermission[] = PERMISSION_DEFINITIONS.map((p) => p.key);

export function userHasPermission(
  user: User | null | undefined,
  required: StaffPermission | StaffPermission[]
): boolean {
  if (!user) return false;
  if (user.role === "HALL_OWNER" || user.role === "SUPER_ADMIN") {
    return true;
  }
  if (user.role !== "STAFF") {
    return false;
  }
  const perms = Array.isArray(user.permissions) ? user.permissions : [];
  const requiredList = Array.isArray(required) ? required : [required];
  return requiredList.some((perm) => perms.includes(perm));
}

export function getFirstAllowedDashboardRoute(user: User | null | undefined): string {
  if (!user) return "/login";
  if (user.role === "SUPER_ADMIN") return "/super-admin";
  if (user.role === "HALL_OWNER") return "/dashboard";

  const routes: { href: string; perms: StaffPermission[] }[] = [
    { href: "/dashboard", perms: [STAFF_PERMISSIONS.DASHBOARD_ACCESS] },
    { href: "/dashboard/calendar", perms: [STAFF_PERMISSIONS.MANAGE_CALENDAR] },
    { href: "/dashboard/bookings", perms: [STAFF_PERMISSIONS.MANAGE_BOOKINGS] },
    {
      href: "/dashboard/customers",
      perms: [
        STAFF_PERMISSIONS.MANAGE_BOOKINGS,
        STAFF_PERMISSIONS.MANAGE_PAYMENTS,
        STAFF_PERMISSIONS.VIEW_PAYMENT_HISTORY,
      ],
    },
    {
      href: "/dashboard/payments",
      perms: [STAFF_PERMISSIONS.MANAGE_PAYMENTS, STAFF_PERMISSIONS.VIEW_PAYMENT_HISTORY],
    },
    { href: "/dashboard/reports", perms: [STAFF_PERMISSIONS.VIEW_REPORTS] },
    {
      href: "/dashboard/settings",
      perms: [
        STAFF_PERMISSIONS.MANAGE_HALL_SETTINGS,
        STAFF_PERMISSIONS.MANAGE_STAFF,
        STAFF_PERMISSIONS.MANAGE_BOOKINGS,
      ],
    },
  ];

  const found = routes.find((r) => userHasPermission(user, r.perms));
  return found ? found.href : "/dashboard";
}
