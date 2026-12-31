"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/context/auth-context";
import { useScrollLock } from "@/hooks/use-scroll-lock";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { GlassSidebar } from "@/components/layout/glass-sidebar";
import { UserMenu } from "@/components/layout/user-menu";
import {
  LayoutDashboard,
  Users,
  Settings,
  ShieldCheck,
  Menu,
  UserCheck,
} from "lucide-react";

const NAV_ITEMS = [
  { name: "Overview", href: "/super-admin", icon: LayoutDashboard },
  { name: "Hall Owners", href: "/super-admin/owners", icon: Users },
  { name: "Owner Access", href: "/super-admin/access", icon: UserCheck },
  { name: "System Settings", href: "/super-admin/settings", icon: Settings },
];

const MOBILE_BOTTOM_NAV = [
  { name: "Overview", href: "/super-admin", icon: LayoutDashboard },
  { name: "Owners", href: "/super-admin/owners", icon: Users },
  { name: "Access", href: "/super-admin/access", icon: UserCheck },
  { name: "Settings", href: "/super-admin/settings", icon: Settings },
];

export default function SuperAdminLayout({ children }: { children: React.ReactNode }) {
  const { user, isLoading, logout } = useAuth();
  const router = useRouter();
  const pathname = usePathname();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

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
      } else if (user.role !== "SUPER_ADMIN") {
        router.push("/dashboard");
      }
    }
  }, [user, isLoading, router, pathname]);

  if (isLoading || !user || user.role !== "SUPER_ADMIN") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f5f0e8]">
        <div className="flex flex-col items-center gap-3">
          <div className="h-9 w-9 animate-spin rounded-full border-4 border-[#1e382b] border-t-transparent" />
          <p className="text-sm font-semibold text-[#6c726d]">Loading Super Admin Portal...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen lg:h-screen lg:max-h-screen bg-[#f5f0e8] flex overflow-hidden">
      <GlassSidebar
        brandTitle="Chamkani Admin"
        brandSubtitle={user.email || "admin@chamkani.com"}
        brandIcon={ShieldCheck}
        mobileSubLabel="Chamkani Portal"
        navItems={NAV_ITEMS}
        pathname={pathname}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        userName={user.name}
        userEmail={user.email}
        fallbackInitial="A"
        onLogout={() => logout()}
        profileHref="/super-admin/settings"
        quickAction={{
          label: "Add Hall Owner",
          onClick: () => router.push("/super-admin/owners?action=new"),
        }}
      />

      {/* ============================================================== */}
      {/* MAIN CONTENT AREA WITH TOP NAV BAR                             */}
      {/* ============================================================== */}
      <div className="flex flex-1 flex-col overflow-hidden h-full min-h-0 bg-[#f5f0e8]">
        {/* Professional Top Navigation Bar (Matches Owner Portal height & palette) */}
        <header className="h-12 border-b border-[#e5ded4] bg-[#faf7f2] px-3 sm:px-6 flex items-center justify-between shrink-0 z-30 transition-colors">
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Mobile Drawer Toggle Button */}
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden rounded-xl p-1.5 sm:p-2 text-[#6c726d] hover:text-[#1f2421] hover:bg-[#ebe3d7] transition cursor-pointer shrink-0"
              aria-label="Open navigation menu"
            >
              <Menu className="h-5 w-5" />
            </button>
            <span className="lg:hidden text-sm font-extrabold text-[#1f2421] tracking-tight truncate">
              Chamkani Admin
            </span>
          </div>

          {/* Right Header Controls */}
          <div className="flex items-center gap-2 sm:gap-3 shrink-0">
            <NotificationBell role="SUPER_ADMIN" />

            <UserMenu
              name={user.name}
              email={user.email}
              roleLabel={"Super Admin"}
              profileHref="/super-admin/settings"
              onLogout={() => logout()}
            />
          </div>
        </header>

        {/* Main Content Viewport */}
        <main className="flex-1 min-h-0 overflow-y-auto p-3 sm:p-4 lg:px-6 lg:py-3 pb-28 lg:pb-4 bg-[#f5f0e8]">
          {children}
        </main>

        {/* Mobile Bottom Navigation Dock */}
        <nav className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#faf7f2]/95 backdrop-blur-md border-t border-[#e5ded4] shadow-[0_-4px_20px_rgba(0,0,0,0.06)] px-2 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))] flex items-center justify-around">
          {MOBILE_BOTTOM_NAV.map((item) => {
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
