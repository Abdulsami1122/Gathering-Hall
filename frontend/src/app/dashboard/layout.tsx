"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { useAuth } from "@/context/auth-context";
import { hallApi } from "@/services/api/hall.api";
import { useScrollLock } from "@/hooks/use-scroll-lock";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { TrialBadge } from "@/components/plans/trial-badge";
import { TrialExpiredAlert } from "@/components/plans/trial-expired-alert";
import { STAFF_PERMISSIONS, StaffPermission } from "@/lib/permissions";
import { GlassSidebar } from "@/components/layout/glass-sidebar";
import {
  LayoutDashboard,
  Building2,
  CalendarDays,
  CalendarCheck2,
  Users,
  CreditCard,
  BarChart3,
  Settings,
  Menu,
  AlertCircle,
} from "lucide-react";

const NAV_ITEMS: {
  name: string;
  href: string;
  icon: any;
  requiredPerms: StaffPermission[];
}[] = [
  {
    name: "Overview",
    href: "/dashboard",
    icon: LayoutDashboard,
    requiredPerms: [STAFF_PERMISSIONS.DASHBOARD_ACCESS],
  },
  {
    name: "Availability Calendar",
    href: "/dashboard/calendar",
    icon: CalendarDays,
    requiredPerms: [STAFF_PERMISSIONS.MANAGE_CALENDAR],
  },
  {
    name: "Bookings",
    href: "/dashboard/bookings",
    icon: CalendarCheck2,
    requiredPerms: [STAFF_PERMISSIONS.MANAGE_BOOKINGS],
  },
  {
    name: "Customers & Ledger",
    href: "/dashboard/customers",
    icon: Users,
    requiredPerms: [
      STAFF_PERMISSIONS.MANAGE_BOOKINGS,
      STAFF_PERMISSIONS.MANAGE_PAYMENTS,
      STAFF_PERMISSIONS.VIEW_PAYMENT_HISTORY,
    ],
  },
  {
    name: "Payments",
    href: "/dashboard/payments",
    icon: CreditCard,
    requiredPerms: [STAFF_PERMISSIONS.MANAGE_PAYMENTS, STAFF_PERMISSIONS.VIEW_PAYMENT_HISTORY],
  },
  {
    name: "Income Reports",
    href: "/dashboard/reports",
    icon: BarChart3,
    requiredPerms: [STAFF_PERMISSIONS.VIEW_REPORTS],
  },
  {
    name: "Settings",
    href: "/dashboard/settings",
    icon: Settings,
    requiredPerms: [
      STAFF_PERMISSIONS.MANAGE_HALL_SETTINGS,
      STAFF_PERMISSIONS.MANAGE_STAFF,
      STAFF_PERMISSIONS.MANAGE_BOOKINGS,
    ],
  },
];

const MOBILE_BOTTOM_NAV: {
  name: string;
  href: string;
  icon: any;
  requiredPerms: StaffPermission[];
}[] = [
  {
    name: "Overview",
    href: "/dashboard",
    icon: LayoutDashboard,
    requiredPerms: [STAFF_PERMISSIONS.DASHBOARD_ACCESS],
  },
  {
    name: "Calendar",
    href: "/dashboard/calendar",
    icon: CalendarDays,
    requiredPerms: [STAFF_PERMISSIONS.MANAGE_CALENDAR],
  },
  {
    name: "Bookings",
    href: "/dashboard/bookings",
    icon: CalendarCheck2,
    requiredPerms: [STAFF_PERMISSIONS.MANAGE_BOOKINGS],
  },
  {
    name: "Payments",
    href: "/dashboard/payments",
    icon: CreditCard,
    requiredPerms: [STAFF_PERMISSIONS.MANAGE_PAYMENTS, STAFF_PERMISSIONS.VIEW_PAYMENT_HISTORY],
  },
  {
    name: "Customers",
    href: "/dashboard/customers",
    icon: Users,
    requiredPerms: [
      STAFF_PERMISSIONS.MANAGE_BOOKINGS,
      STAFF_PERMISSIONS.MANAGE_PAYMENTS,
      STAFF_PERMISSIONS.VIEW_PAYMENT_HISTORY,
    ],
  },
];

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const { user, isLoading, logout, hasPermission, brandSettings, updateBrandSettings } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const visibleNavItems = NAV_ITEMS.filter((item) => hasPermission(item.requiredPerms));
  const visibleMobileNavItems = MOBILE_BOTTOM_NAV.filter((item) =>
    hasPermission(item.requiredPerms)
  );

  // Ensure the active owner/staff hall name is synced in the sidebar immediately after login/account switch
  const { data: ownerHallData } = useQuery({
    queryKey: ["owner-hall-single", user?.ownerId || user?.id],
    queryFn: async () => {
      const res = await hallApi.getAll();
      const list = (res as any)?.halls || [];
      return list[0] || null;
    },
    enabled: !!user && (user.role === "HALL_OWNER" || user.role === "STAFF"),
  });

  useEffect(() => {
    if (ownerHallData?.name && ownerHallData.name !== brandSettings.hallName) {
      updateBrandSettings({ hallName: ownerHallData.name });
    }
  }, [ownerHallData?.name, brandSettings.hallName, updateBrandSettings]);

  useScrollLock(mobileMenuOpen);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileMenuOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileMenuOpen]);

  useEffect(() => {
    if (!isLoading) {
      if (!user) {
        router.push("/login?redirectTo=" + encodeURIComponent(pathname));
      } else if (user.role === "SUPER_ADMIN") {
        router.push("/super-admin");
      }
    }
  }, [user, isLoading, router, pathname]);

  if (isLoading || !user) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f5f0e8]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-4 border-[#1e382b] border-t-transparent" />
          <p className="text-sm font-semibold text-[#6c726d]">Loading Chamkani Portal...</p>
        </div>
      </div>
    );
  }

  if (user.role === "HALL_OWNER" && user.status !== "APPROVED") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f5f0e8] p-4">
        <div className="max-w-md rounded-2xl border border-red-200 bg-[#faf7f2] p-7 text-center">
          <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-xl bg-red-100 text-red-600">
            <AlertCircle className="h-7 w-7" />
          </div>
          <h2 className="mt-4 text-xl font-bold text-[#1f2421]">Account Blocked</h2>
          <p className="mt-2 text-sm text-[#6c726d] leading-relaxed">
            Your Hall Owner account has been blocked by the administrator. Please contact support for assistance.
          </p>
          <div className="mt-6">
            <button
              onClick={() => logout()}
              className="w-full rounded-xl bg-[#ebe3d7] py-3 text-sm font-bold text-[#1f2421] hover:bg-[#dfd6c8] transition"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen lg:h-screen lg:max-h-screen bg-[#f5f0e8] flex overflow-hidden">
      <GlassSidebar
        brandTitle={brandSettings.hallName || "Chamkani Hall"}
        brandSubtitle={user.email || "owner@chamkani.com"}
        brandLogoUrl={brandSettings.logoUrl}
        brandIcon={Building2}
        mobileSubLabel="Owner Portal"
        navItems={visibleNavItems}
        pathname={pathname}
        collapsed={sidebarCollapsed}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        userName={user.name}
        userEmail={user.email}
        fallbackInitial="O"
        onLogout={() => logout()}
      />

      {/* ============================================================== */}
      {/* MAIN CONTENT AREA WITH TOP NAV BAR                             */}
      {/* ============================================================== */}
      <div className="flex flex-1 flex-col overflow-hidden h-full min-h-0 bg-[#f5f0e8]">
        {/* Professional Top Navigation Bar */}
        <header className="h-12 border-b border-[#e5ded4] bg-[#faf7f2] px-3 sm:px-6 flex items-center justify-between shrink-0 z-30 transition-colors">
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Hamburger Toggle Button: Collapses Desktop Sidebar, Opens Mobile Drawer */}
            <button
              onClick={() => {
                if (typeof window !== "undefined" && window.innerWidth < 1024) {
                  setMobileMenuOpen(true);
                } else {
                  setSidebarCollapsed((prev) => !prev);
                }
              }}
              className="rounded-xl p-1.5 sm:p-2 text-[#6c726d] hover:text-[#1f2421] hover:bg-[#ebe3d7] transition cursor-pointer shrink-0"
              aria-label="Toggle navigation"
              title={sidebarCollapsed ? "Expand sidebar" : "Collapse to icons"}
            >
              <Menu className="h-5 w-5" />
            </button>
          </div>

          {/* Right Header Controls */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            {/* Free-trial owners: days left + plans */}
            {user.role === "HALL_OWNER" && <TrialBadge />}

            {/* Functional Real-Time Notification Bell Dropdown */}
            <NotificationBell role={user.role === "STAFF" ? "STAFF" : "HALL_OWNER"} />

            {/* User Profile Avatar */}
            <div className="flex items-center gap-2 pl-2 border-l border-[#e5ded4] shrink-0">
              <div className="flex h-8 w-8 sm:h-9 sm:w-9 items-center justify-center rounded-full bg-gradient-to-tr from-[#1e382b] to-[#2d4a3b] text-white font-extrabold text-xs ring-2 ring-[#1e382b]/20 shrink-0">
                {user.name ? user.name.charAt(0).toUpperCase() : "O"}
              </div>
              <div className="hidden md:block">
                <p className="text-xs font-bold text-[#1f2421] leading-tight">{user.name}</p>
                <p className="text-[10px] text-[#6c726d] font-medium leading-tight">
                  {user.role === "STAFF" ? "Staff Member" : "Hall Owner"}
                </p>
              </div>
            </div>
          </div>
        </header>

        {/* Main Content Viewport */}
        <main
          className={`flex-1 min-h-0 bg-[#f5f0e8] ${
            pathname === "/dashboard/calendar"
              ? "overflow-y-auto lg:overflow-hidden p-0 flex flex-col pb-24 lg:pb-0 h-full"
              : "overflow-y-auto p-3 sm:p-5 lg:px-6 lg:py-5 pb-24 lg:pb-5"
          }`}
        >
          <div className={pathname === "/dashboard/calendar" ? "px-3 pt-3 sm:px-5 empty:hidden" : "empty:hidden"}>
            <TrialExpiredAlert />
          </div>
          {children}
        </main>

        {/* Mobile Bottom Navigation Dock */}
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#faf7f2]/95 backdrop-blur-md border-t border-[#e5ded4] shadow-[0_-4px_20px_rgba(0,0,0,0.06)] px-2 py-1.5 flex items-center justify-around">
          {visibleMobileNavItems.map((item) => {
            const Icon = item.icon;
            const isActive = pathname === item.href;
            return (
              <Link
                key={item.name}
                href={item.href}
                className={`flex flex-col items-center justify-center flex-1 py-1 px-1 rounded-xl transition-all ${
                  isActive
                    ? "text-[#1e382b] font-bold"
                    : "text-[#6c726d] hover:text-[#1f2421] font-medium"
                }`}
              >
                <div className={`relative p-1 rounded-lg transition-colors ${isActive ? "bg-[#ebe3d7]" : ""}`}>
                  <Icon className={`h-5 w-5 ${isActive ? "text-[#1e382b]" : "text-[#6c726d]"}`} />
                  {isActive && (
                    <span className="absolute -top-0.5 right-0.5 h-1.5 w-1.5 rounded-full bg-[#1e382b] shadow-[0_0_6px_#1e382b]" />
                  )}
                </div>
                <span className="text-[10px] mt-0.5 tracking-tight truncate max-w-[64px]">
                  {item.name}
                </span>
              </Link>
            );
          })}
        </nav>
      </div>
    </div>
  );
}
