"use client";

import React from "react";
import Link from "next/link";
import { LogOut, Menu, Plus, X, type LucideIcon } from "lucide-react";

export interface GlassSidebarNavItem {
  name: string;
  href: string;
  icon: LucideIcon;
}

interface GlassSidebarProps {
  brandTitle: string;
  brandSubtitle: string;
  brandLogoUrl?: string | null;
  brandIcon: LucideIcon;
  mobileSubLabel: string;
  navItems: GlassSidebarNavItem[];
  pathname: string;
  collapsed: boolean;
  onToggleCollapse?: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  userName?: string | null;
  userEmail?: string | null;
  fallbackInitial?: string;
  onLogout: () => void;
  /** Where the avatar and name at the bottom lead. */
  profileHref: string;
  quickAction?: {
    label: string;
    onClick: () => void;
  };
}

const GLASS_SHELL_CLASSES =
  "bg-[#fbf8f2] border border-[#e5ded4] text-[#1f2421] shadow-[0_14px_38px_rgba(60,48,28,0.10),0_2px_8px_rgba(60,48,28,0.05)]";

const ACTIVE_PILL_CLASSES =
  "bg-[#1e382b] border border-[#1e382b] text-white shadow-[0_8px_20px_rgba(30,56,43,0.26)]";

function GlassAmbientBackdrop({ roundedClass }: { roundedClass: string }) {
  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden ${roundedClass}`}
    >
      <div className="absolute inset-0 bg-gradient-to-b from-white/70 via-transparent to-[#efe7d8]/60" />
    </div>
  );
}

export function GlassSidebar({
  brandTitle,
  brandSubtitle,
  brandLogoUrl,
  brandIcon: BrandIcon,
  mobileSubLabel,
  navItems,
  pathname,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
  userName,
  userEmail,
  fallbackInitial = "U",
  onLogout,
  profileHref,
  quickAction,
}: GlassSidebarProps) {
  const initial = userName ? userName.charAt(0).toUpperCase() : fallbackInitial;

  const renderBrandBadge = (sizeClass = "h-11 w-11", iconClass = "h-5 w-5") =>
    brandLogoUrl ? (
      <div
        className={`${sizeClass} shrink-0 rounded-full overflow-hidden border border-[#e5ded4] bg-white shadow-[0_4px_12px_rgba(60,48,28,0.12)] flex items-center justify-center`}
      >
        <img src={brandLogoUrl} alt={brandTitle} className="h-full w-full object-cover rounded-full" />
      </div>
    ) : (
      <div
        className={`${sizeClass} shrink-0 rounded-full bg-gradient-to-br from-[#fbbf24] via-[#f5b400] to-[#eab308] border border-white/60 shadow-[0_4px_12px_rgba(245,180,0,0.32),inset_0_1px_1px_rgba(255,255,255,0.65)] flex items-center justify-center`}
      >
        <BrandIcon className={`${iconClass} text-[#18181b] stroke-[2.1]`} />
      </div>
    );

  return (
    <>
      {/* ============================================================== */}
      {/* DESKTOP SIDEBAR                                                */}
      {/* ============================================================== */}
      <aside
        className={`hidden lg:flex flex-col my-3 ml-3 shrink-0 z-40 select-none h-[calc(100vh-24px)] transition-all duration-300 ease-in-out relative ${GLASS_SHELL_CLASSES} ${
          collapsed ? "w-[74px] rounded-[22px] overflow-visible" : "w-64 rounded-[24px] overflow-hidden"
        }`}
      >
        <GlassAmbientBackdrop roundedClass={collapsed ? "rounded-[22px]" : "rounded-[24px]"} />

        {/* Brand Header */}
        <div
          className={`relative z-10 flex border-b border-[#e5ded4]/90 transition-all duration-300 shrink-0 ${
            collapsed
              ? "flex-col items-center justify-center gap-2 px-2 py-3"
              : "items-center justify-between gap-2 px-4 py-3.5"
          }`}
        >
          {collapsed && onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="h-9 w-9 rounded-xl bg-white border border-[#e5ded4] text-[#4a4338] hover:text-[#1f2421] hover:border-[#1e382b]/35 hover:bg-[#fffdf9] shadow-[0_1px_2px_rgba(60,48,28,0.05)] flex items-center justify-center transition cursor-pointer shrink-0"
              aria-label="Expand sidebar"
              title="Expand sidebar"
            >
              <Menu className="h-[17px] w-[17px]" />
            </button>
          )}
          <div className={`flex items-center gap-3 min-w-0 ${collapsed ? "justify-center" : "flex-1"}`}>
            {renderBrandBadge(collapsed ? "h-9 w-9" : "h-10 w-10", collapsed ? "h-[18px] w-[18px]" : "h-5 w-5")}
            {!collapsed && (
              <div className="overflow-hidden truncate flex-1 min-w-0">
                <h1 className="text-[15px] font-bold text-[#1f2421] tracking-tight leading-tight truncate">
                  {brandTitle}
                </h1>
                <p className="text-[11.5px] text-[#7a6f60] truncate leading-tight mt-0.5 font-medium">
                  {brandSubtitle}
                </p>
              </div>
            )}
          </div>
          {!collapsed && onToggleCollapse && (
            <button
              type="button"
              onClick={onToggleCollapse}
              className="h-8.5 w-8.5 rounded-xl bg-white/85 border border-[#e5ded4] text-[#5c5346] hover:text-[#1f2421] hover:bg-white hover:border-[#1e382b]/35 shadow-[0_1px_2px_rgba(60,48,28,0.04)] flex items-center justify-center transition cursor-pointer shrink-0"
              aria-label="Collapse sidebar"
              title="Collapse to icons"
            >
              <Menu className="h-4 w-4" />
            </button>
          )}
        </div>

        {/* Optional Quick Action (e.g. Super Admin "+ Add Hall Owner") */}
        {quickAction &&
          (!collapsed ? (
            <div className="relative z-10 px-3 pt-3 pb-1 shrink-0">
              <button
                onClick={quickAction.onClick}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl bg-[#1e382b] hover:bg-[#2d4a3b] border border-[#1e382b] text-white font-semibold text-xs shadow-[0_6px_16px_rgba(30,56,43,0.22)] transition active:scale-[0.98] cursor-pointer"
              >
                <Plus className="h-4 w-4 stroke-[2.4]" />
                <span>{quickAction.label}</span>
              </button>
            </div>
          ) : (
            <div className="relative z-10 pt-2.5 pb-0.5 flex justify-center group shrink-0">
              <button
                onClick={quickAction.onClick}
                aria-label={quickAction.label}
                className="h-9.5 w-9.5 flex items-center justify-center rounded-xl bg-[#1e382b] hover:bg-[#2d4a3b] border border-[#1e382b] text-white shadow-[0_4px_12px_rgba(30,56,43,0.24)] transition active:scale-95 cursor-pointer"
              >
                <Plus className="h-4.5 w-4.5 stroke-[2.4] group-hover:scale-110 transition-transform duration-200" />
              </button>
              <div className="absolute left-full ml-3 top-1/2 -translate-y-1/2 px-3 py-1.5 rounded-lg bg-[#1e382b] text-white font-semibold text-xs shadow-lg opacity-0 pointer-events-none group-hover:opacity-100 transition-all duration-150 scale-95 group-hover:scale-100 origin-left z-50 whitespace-nowrap flex items-center">
                <span className="absolute -left-1 top-1/2 -translate-y-1/2 w-2 h-2 bg-[#1e382b] rotate-45" />
                <span>{quickAction.label}</span>
              </div>
            </div>
          ))}

        {/* Navigation Links */}
        {!collapsed ? (
          <nav className="relative z-10 flex-1 space-y-1.5 px-3 py-3 overflow-y-auto overflow-x-hidden [scrollbar-width:none] [-ms-overflow-style:none] [&::-webkit-scrollbar]:hidden">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  className={`relative flex items-center gap-2.5 rounded-full py-1.5 pr-3 transition-all duration-200 group ${
                    isActive
                      ? `${ACTIVE_PILL_CLASSES} pl-2 font-semibold`
                      : "pl-3 text-[#4a4338] hover:text-[#1f2421] hover:bg-[#1e382b]/[0.06] border border-transparent font-medium"
                  }`}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="h-5 w-[3px] rounded-full bg-white shadow-[0_0_8px_1px_rgba(255,255,255,0.7)] shrink-0"
                    />
                  )}
                  <span
                    className={`h-8.5 w-8.5 rounded-xl flex items-center justify-center shrink-0 transition-all duration-200 ${
                      isActive
                        ? "bg-white/15 border border-white/25 text-white"
                        : "bg-white border border-[#e5ded4] text-[#1e382b] shadow-[0_1px_2px_rgba(60,48,28,0.06)] group-hover:border-[#1e382b]/30"
                    }`}
                  >
                    <Icon className="h-[17px] w-[17px]" />
                  </span>
                  <span className="truncate text-[13px] tracking-[-0.01em]">{item.name}</span>
                </Link>
              );
            })}
          </nav>
        ) : (
          <nav className="relative z-10 flex-1 flex flex-col items-center justify-start space-y-1.5 py-2.5 overflow-visible">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <div key={item.name} className="relative group flex justify-center">
                  <Link
                    href={item.href}
                    aria-label={item.name}
                    className={`flex items-center justify-center h-9.5 w-9.5 rounded-xl transition-all duration-200 relative ${
                      isActive
                        ? "bg-[#1e382b] text-white border border-[#1e382b] shadow-[0_6px_14px_rgba(30,56,43,0.28)]"
                        : "bg-white border border-[#e5ded4] text-[#1e382b] hover:border-[#1e382b]/35 hover:bg-[#fffdf9] shadow-[0_1px_2px_rgba(60,48,28,0.04)]"
                    }`}
                  >
                    <Icon className="h-[17px] w-[17px] shrink-0 transition-transform duration-200 group-hover:scale-105" />
                  </Link>
                  <div className="absolute left-full ml-3 top-1/2 -translate-y-1/2 px-3 py-1.5 rounded-lg bg-[#1e382b] text-white font-semibold text-xs shadow-lg opacity-0 pointer-events-none group-hover:opacity-100 transition-all duration-150 scale-95 group-hover:scale-100 origin-left z-50 whitespace-nowrap flex items-center">
                    <span className="absolute -left-1 top-1/2 -translate-y-1/2 w-2 h-2 bg-[#1e382b] rotate-45" />
                    <span>{item.name}</span>
                  </div>
                </div>
              );
            })}
          </nav>
        )}

        {/* User Account Footer */}
        <div
          className={`relative z-10 border-t border-[#e5ded4]/90 transition-all duration-300 shrink-0 ${
            collapsed ? "px-2 py-2.5" : "px-3.5 py-3"
          }`}
        >
          {!collapsed ? (
            <div className="flex items-center justify-between gap-2">
              <Link
                href={profileHref}
                onClick={onCloseMobile}
                title="My Profile"
                className="flex items-center gap-2.5 min-w-0 flex-1 rounded-xl p-1 -ml-1 hover:bg-[#1e382b]/[0.06] transition"
              >
                <div className="h-9.5 w-9.5 shrink-0 rounded-full bg-gradient-to-br from-[#2d4a3b] to-[#1e382b] border border-white/40 text-white flex items-center justify-center font-bold text-sm shadow-[0_4px_12px_rgba(30,56,43,0.28)]">
                  {initial}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-bold text-[#1f2421] truncate leading-tight">
                    {userName}
                  </p>
                  <p className="text-[11px] text-[#7a6f60] truncate leading-tight mt-0.5">
                    {userEmail}
                  </p>
                </div>
              </Link>
              <div className="flex items-center pl-2 border-l border-[#e5ded4] shrink-0">
                <button
                  onClick={onLogout}
                  title="Sign Out"
                  className="rounded-xl p-2 text-[#7a6f60] hover:text-rose-700 hover:bg-rose-50 transition cursor-pointer"
                >
                  <LogOut className="h-[18px] w-[18px]" />
                </button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1.5">
              <div className="relative group flex justify-center">
                <Link
                  href={profileHref}
                  aria-label={`My Profile (${userName ?? ""})`}
                  className="h-9 w-9 shrink-0 rounded-full bg-gradient-to-br from-[#2d4a3b] to-[#1e382b] border border-white/40 text-white flex items-center justify-center font-bold text-xs shadow-[0_4px_10px_rgba(30,56,43,0.26)] hover:ring-2 hover:ring-[#1e382b]/20 transition"
                >
                  {initial}
                </Link>
                <div className="absolute left-full ml-3 top-1/2 -translate-y-1/2 px-3 py-1.5 rounded-lg bg-[#1e382b] text-white font-semibold text-xs shadow-lg opacity-0 pointer-events-none group-hover:opacity-100 transition-all duration-150 scale-95 group-hover:scale-100 origin-left z-50 whitespace-nowrap flex items-center">
                  <span className="absolute -left-1 top-1/2 -translate-y-1/2 w-2 h-2 bg-[#1e382b] rotate-45" />
                  <span>{userName || "My Profile"}</span>
                </div>
              </div>
              <div className="relative group flex justify-center">
                <button
                  type="button"
                  onClick={onLogout}
                  aria-label="Sign Out"
                  className="h-8 w-8 rounded-xl flex items-center justify-center text-[#7a6f60] hover:text-rose-700 hover:bg-rose-50 border border-transparent hover:border-rose-200 transition cursor-pointer"
                >
                  <LogOut className="h-[16px] w-[16px]" />
                </button>
                <div className="absolute left-full ml-3 top-1/2 -translate-y-1/2 px-3 py-1.5 rounded-lg bg-rose-700 text-white font-semibold text-xs shadow-lg opacity-0 pointer-events-none group-hover:opacity-100 transition-all duration-150 scale-95 group-hover:scale-100 origin-left z-50 whitespace-nowrap flex items-center">
                  <span className="absolute -left-1 top-1/2 -translate-y-1/2 w-2 h-2 bg-rose-700 rotate-45" />
                  <span>Sign Out</span>
                </div>
              </div>
            </div>
          )}
        </div>
      </aside>

      {/* ============================================================== */}
      {/* MOBILE GLASSMORPHISM SLIDE-OUT DRAWER                          */}
      {/* ============================================================== */}
      <div
        className={`lg:hidden fixed inset-0 z-50 bg-black/50 backdrop-blur-xs transition-opacity duration-300 ease-in-out ${
          mobileOpen ? "opacity-100 pointer-events-auto" : "opacity-0 pointer-events-none"
        }`}
        onClick={onCloseMobile}
        aria-hidden={!mobileOpen}
      >
        <div
          className={`fixed inset-y-2 left-2 w-[290px] sm:w-[310px] max-w-[85vw] rounded-[28px] overflow-hidden flex flex-col transition-transform duration-300 ease-[cubic-bezier(0.16,1,0.3,1)] ${GLASS_SHELL_CLASSES} ${
            mobileOpen ? "translate-x-0" : "-translate-x-[110%]"
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          <GlassAmbientBackdrop roundedClass="rounded-[28px]" />

          {/* Mobile Header */}
          <div className="relative z-10 flex items-center justify-between border-b border-[#e5ded4] px-4 py-4">
            <div className="flex items-center gap-3 min-w-0">
              {renderBrandBadge("h-10 w-10", "h-5 w-5")}
              <div className="min-w-0">
                <h2 className="font-bold text-[#1f2421] text-[15px] leading-tight truncate">
                  {brandTitle}
                </h2>
                <span className="text-[11px] font-medium text-[#7a6f60] block truncate mt-0.5">
                  {userEmail || mobileSubLabel}
                </span>
              </div>
            </div>
            <button
              onClick={onCloseMobile}
              className="rounded-xl p-2 text-[#7a6f60] hover:text-[#1f2421] hover:bg-[#1e382b]/[0.06] transition cursor-pointer shrink-0"
              aria-label="Close menu"
            >
              <X className="h-5 w-5" />
            </button>
          </div>

          {quickAction && (
            <div className="relative z-10 px-3 pt-3.5 pb-1 shrink-0">
              <button
                onClick={() => {
                  onCloseMobile();
                  quickAction.onClick();
                }}
                className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-2xl bg-[#1e382b] hover:bg-[#2d4a3b] border border-[#1e382b] text-white font-semibold text-xs shadow-[0_6px_16px_rgba(30,56,43,0.25)] transition active:scale-[0.98] cursor-pointer"
              >
                <Plus className="h-4 w-4 stroke-[2.4]" />
                <span>{quickAction.label}</span>
              </button>
            </div>
          )}

          {/* Mobile Nav Items */}
          <nav className="relative z-10 flex-1 space-y-1.5 overflow-y-auto overscroll-contain px-3 py-3.5">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = pathname === item.href;
              return (
                <Link
                  key={item.name}
                  href={item.href}
                  onClick={onCloseMobile}
                  className={`relative flex items-center gap-2.5 rounded-full py-1.5 pr-3 transition-all duration-200 group ${
                    isActive
                      ? `${ACTIVE_PILL_CLASSES} pl-2 font-semibold`
                      : "pl-3 text-[#4a4338] hover:text-[#1f2421] hover:bg-[#1e382b]/[0.06] border border-transparent font-medium"
                  }`}
                >
                  {isActive && (
                    <span
                      aria-hidden="true"
                      className="h-5 w-[3px] rounded-full bg-white shadow-[0_0_8px_1px_rgba(255,255,255,0.7)] shrink-0"
                    />
                  )}
                  <span
                    className={`h-8.5 w-8.5 rounded-xl flex items-center justify-center shrink-0 transition-all duration-200 ${
                      isActive
                        ? "bg-white/15 border border-white/25 text-white"
                        : "bg-white border border-[#e5ded4] text-[#1e382b] shadow-[0_1px_2px_rgba(60,48,28,0.06)]"
                    }`}
                  >
                    <Icon className="h-[17px] w-[17px]" />
                  </span>
                  <span className="truncate text-[13.5px]">{item.name}</span>
                </Link>
              );
            })}
          </nav>

          {/* Mobile Footer */}
          <div className="relative z-10 border-t border-[#e5ded4] px-4 py-3.5 mt-auto">
            <div className="flex items-center justify-between gap-2">
              <Link
                href={profileHref}
                onClick={onCloseMobile}
                title="My Profile"
                className="flex items-center gap-2.5 min-w-0 flex-1 rounded-xl hover:bg-[#1e382b]/[0.06] transition"
              >
                <div className="h-10 w-10 shrink-0 rounded-full bg-gradient-to-br from-[#2d4a3b] to-[#1e382b] border border-white/40 text-white flex items-center justify-center font-bold text-sm shadow-[0_4px_12px_rgba(30,56,43,0.3)]">
                  {initial}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-[13.5px] font-bold text-[#1f2421] truncate leading-tight">
                    {userName}
                  </p>
                  <p className="text-[11px] text-[#7a6f60] truncate leading-tight mt-0.5">
                    {userEmail}
                  </p>
                </div>
              </Link>
              <div className="flex items-center pl-2 border-l border-[#e5ded4] shrink-0">
                <button
                  onClick={() => {
                    onCloseMobile();
                    onLogout();
                  }}
                  title="Sign Out"
                  className="rounded-xl p-2 text-[#7a6f60] hover:text-rose-700 hover:bg-rose-50 transition cursor-pointer"
                >
                  <LogOut className="h-[18px] w-[18px]" />
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
