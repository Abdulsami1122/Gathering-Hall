"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { format } from "date-fns";
import { reportApi, SuperAdminOverview } from "@/services/api/report.api";
import { ownerApi, Owner } from "@/services/api/owner.api";
import { useAuth } from "@/context/auth-context";
import { Modal } from "@/components/ui/modal";
import {
  KeyRound,
  CheckCircle2,
  Ban,
  ArrowUpRight,
  Copy,
  Check,
  Plus,
  Settings,
  Users,
  Sparkles,
  ShieldCheck,
  UserPlus,
} from "lucide-react";

export default function SuperAdminOverviewPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [resetModalOwner, setResetModalOwner] = useState<Owner | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetSuccessMsg, setResetSuccessMsg] = useState<string | null>(null);
  const [copiedPass, setCopiedPass] = useState(false);

  // Fetch overview counts & chart
  const { data: overviewData, isLoading: overviewLoading } = useQuery<SuperAdminOverview>({
    queryKey: ["super-admin-overview"],
    queryFn: async () => {
      const res = await reportApi.getOverview();
      return res as SuperAdminOverview;
    },
  });

  // Fetch recent owners list
  const { data: ownersData, isLoading: ownersLoading } = useQuery({
    queryKey: ["admin-recent-owners"],
    queryFn: async () => {
      const res = await ownerApi.getAll({ limit: 5 });
      return res as { owners: Owner[]; pagination: { total: number } };
    },
  });

  // Status mutation (Activate / Deactivate)
  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "APPROVED" | "BLOCKED" | "PENDING" }) =>
      ownerApi.updateStatus(id, status),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-recent-owners"] });
      queryClient.invalidateQueries({ queryKey: ["super-admin-overview"] });
      queryClient.invalidateQueries({ queryKey: ["admin-owners"] });
    },
  });

  // Password reset mutation
  const resetPasswordMutation = useMutation({
    mutationFn: ({ id, pass }: { id: string; pass: string }) =>
      ownerApi.resetPassword(id, pass),
    onSuccess: () => {
      setResetSuccessMsg("Password updated successfully! Share the temporary password with the owner.");
      queryClient.invalidateQueries({ queryKey: ["admin-recent-owners"] });
    },
  });

  const handleGeneratePassword = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789!@#$";
    let gen = "";
    for (let i = 0; i < 10; i++) {
      gen += chars.charAt(Math.floor(Math.random() * chars.length));
    }
    setNewPassword(gen);
    setCopiedPass(false);
  };

  const handleCopyPassword = () => {
    if (newPassword) {
      navigator.clipboard.writeText(newPassword);
      setCopiedPass(true);
      setTimeout(() => setCopiedPass(false), 2000);
    }
  };

  const handleResetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetModalOwner || !newPassword) return;
    setResetSuccessMsg(null);
    resetPasswordMutation.mutate({ id: resetModalOwner.id, pass: newPassword });
  };

  if (overviewLoading) {
    return (
      <div className="flex h-80 items-center justify-center">
        <div className="h-9 w-9 animate-spin rounded-full border-4 border-[#1e382b] border-t-transparent" />
      </div>
    );
  }

  const totalOwners = overviewData?.totalOwners || 0;
  const approvedOwners = overviewData?.approvedOwners || 0;
  const pendingOwners = overviewData?.pendingOwners || 0;
  const blockedOwners = Math.max(0, totalOwners - approvedOwners - pendingOwners);

  const activePct =
    totalOwners > 0 ? Math.min(100, Math.max(0, Math.round((approvedOwners / totalOwners) * 100))) : 0;
  const pendingPct =
    totalOwners > 0
      ? Math.min(100 - activePct, Math.max(0, Math.round((pendingOwners / totalOwners) * 100)))
      : 0;
  const blockedPct = Math.max(0, 100 - activePct - pendingPct);

  const recentOwners = ownersData?.owners || [];

  return (
    <div className="space-y-3 select-none font-sans">
      {/* ============================================================== */}
      {/* 1. TOP HEADER ROW (Matches Owner Overview Typography)          */}
      {/* ============================================================== */}
      <div
        className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5 animate-overview-in"
        style={{ animationDelay: "0ms" }}
      >
        <div>
          <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-wider text-[#7a6f60]">
            {format(new Date(), "EEEE, d MMMM yyyy")} · SUPER ADMIN
          </p>
          <h1 className="font-serif text-xl sm:text-2xl text-[#1f2421] tracking-tight font-normal leading-tight">
            Welcome back, {user?.name || "Administrator"}
          </h1>
          <p className="text-[11px] sm:text-xs text-[#7a6f60] font-normal">
            {approvedOwners} active partner{approvedOwners === 1 ? "" : "s"}.{" "}
            {pendingOwners > 0
              ? `${pendingOwners} account${pendingOwners === 1 ? "" : "s"} awaiting approval.`
              : "All owner verifications up to date."}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <Link
            href="/super-admin/settings"
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#d6cec3] bg-white hover:bg-[#faf7f2] px-3 py-1.5 text-xs font-semibold text-[#1f2421] transition shadow-2xs"
          >
            <Settings className="h-3.5 w-3.5 text-[#7a6f60]" />
            <span>System Settings</span>
          </Link>
          <Link
            href="/super-admin/owners?action=new"
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-3.5 py-2 text-xs font-semibold text-white hover:-translate-y-0.5 transition-all duration-200 shadow-xs active:scale-[0.98]"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>New owner</span>
          </Link>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 2. MAIN 2-COLUMN GRID (7-col Left, 5-col Right on Desktop)     */}
      {/* ============================================================== */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3.5">
        {/* LEFT COLUMN (7 COLS) */}
        <div className="lg:col-span-7 min-w-0 space-y-3">
          {/* Card 1: Partner Accounts Summary (Matches Owner's Money Card) */}
          <div
            className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-3.5 sm:p-4 shadow-2xs hover:shadow-sm hover:border-[#d6cec3] transition-all duration-500 animate-overview-in"
            style={{ animationDelay: "130ms" }}
          >
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="font-serif text-base sm:text-lg text-[#1f2421] font-normal leading-tight">
                  Partner Accounts
                </h2>
                <p className="text-[11px] text-[#7a6f60] font-normal">
                  Active hall owners vs pending & blocked accounts
                </p>
              </div>
              <div className="text-left sm:text-right">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[#7a6f60] block">
                  Total Registered Owners
                </span>
                <span className="font-serif text-xl sm:text-2xl text-[#1f2421] font-normal leading-none">
                  {totalOwners} {totalOwners === 1 ? "Owner" : "Owners"}
                </span>
              </div>
            </div>

            {/* Segmented Progress Bar (Active / Pending / Blocked) */}
            <div className="my-2.5 h-2.5 w-full rounded-full overflow-hidden flex bg-[#e5ded4]/40">
              {activePct > 0 && (
                <div
                  className="h-full bg-[#1e382b] animate-progress-expand transition-all duration-700"
                  style={{ width: `${activePct}%`, animationDelay: "260ms" }}
                />
              )}
              {pendingPct > 0 && (
                <div
                  className="h-full bg-amber-400 animate-progress-expand transition-all duration-700"
                  style={{ width: `${pendingPct}%`, animationDelay: "320ms" }}
                />
              )}
              {blockedPct > 0 && totalOwners > 0 && (
                <div
                  className="h-full animate-progress-expand transition-all duration-700"
                  style={{
                    width: `${blockedPct}%`,
                    backgroundColor: "#dc2626",
                    backgroundImage:
                      "repeating-linear-gradient(45deg, rgba(255,255,255,0.2) 0, rgba(255,255,255,0.2) 6px, transparent 6px, transparent 12px)",
                    animationDelay: "380ms",
                  }}
                />
              )}
            </div>

            {/* 3-Column Metrics */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 sm:gap-3">
              <div className="flex items-center justify-between sm:block rounded-xl bg-white/60 sm:bg-transparent px-3 py-1.5 sm:p-0 border border-[#e5ded4]/60 sm:border-0">
                <div className="flex items-center gap-1.5 text-[11px] text-[#7a6f60] font-normal">
                  <span className="w-2 h-2 bg-[#1e382b] rounded-xs inline-block shrink-0" />
                  <span>Active Owners</span>
                </div>
                <p className="font-bold text-xs sm:text-sm text-[#1e382b] sm:pl-3.5 tabular-nums">
                  {approvedOwners} Approved
                </p>
              </div>

              <div className="flex items-center justify-between sm:block rounded-xl bg-white/60 sm:bg-transparent px-3 py-1.5 sm:p-0 border border-[#e5ded4]/60 sm:border-0">
                <div className="flex items-center gap-1.5 text-[11px] text-[#7a6f60] font-normal">
                  <span className="w-2 h-2 bg-amber-400 rounded-xs inline-block shrink-0" />
                  <span>Pending Verification</span>
                </div>
                <p className="font-bold text-xs sm:text-sm text-amber-800 sm:pl-3.5 tabular-nums">
                  {pendingOwners} Pending
                </p>
              </div>

              <div className="flex items-center justify-between sm:block rounded-xl bg-white/60 sm:bg-transparent px-3 py-1.5 sm:p-0 border border-[#e5ded4]/60 sm:border-0">
                <div className="flex items-center gap-1.5 text-[11px] text-[#7a6f60] font-normal">
                  <span className="w-2 h-2 bg-rose-600 rounded-xs inline-block shrink-0" />
                  <span>Deactivated</span>
                </div>
                <p className="font-bold text-xs sm:text-sm text-rose-700 sm:pl-3.5 tabular-nums">
                  {blockedOwners} Blocked
                </p>
              </div>
            </div>
          </div>

          {/* Card 2: Owner Account Controls & Quick Actions (Owner-Only Scope) */}
          <div
            className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-3.5 sm:p-4 shadow-2xs hover:shadow-sm hover:border-[#d6cec3] transition-all duration-500 animate-overview-in space-y-3"
            style={{ animationDelay: "240ms" }}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-serif text-base sm:text-lg text-[#1f2421] font-normal leading-tight">
                  Owner Administration
                </h2>
                <p className="text-[11px] text-[#7a6f60] font-normal">
                  Manage partner onboarding, credentials, and portal access
                </p>
              </div>
              <Link
                href="/super-admin/owners"
                className="text-xs font-bold text-[#1f2421] underline hover:text-[#1e382b] transition-colors shrink-0"
              >
                Directory
              </Link>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <Link
                href="/super-admin/owners?action=new"
                className="flex items-center justify-between gap-3 rounded-xl border border-[#e5ded4] bg-white hover:bg-[#ebe3d7]/40 p-3 transition group"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-9 w-9 rounded-lg bg-[#eaf5ef] border border-[#cce5d6] text-[#1e382b] flex items-center justify-center shrink-0">
                    <UserPlus className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#1f2421] truncate">Add Hall Owner</p>
                    <p className="text-[11px] text-[#7a6f60] truncate">Create credentials & portal</p>
                  </div>
                </div>
                <ArrowUpRight className="h-4 w-4 text-[#7a6f60] group-hover:text-[#1e382b] shrink-0" />
              </Link>

              <Link
                href="/super-admin/owners"
                className="flex items-center justify-between gap-3 rounded-xl border border-[#e5ded4] bg-white hover:bg-[#ebe3d7]/40 p-3 transition group"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="h-9 w-9 rounded-lg bg-[#fef8ed] border border-[#f4dfb6] text-[#8a5d12] flex items-center justify-center shrink-0">
                    <ShieldCheck className="h-4 w-4" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[#1f2421] truncate">Access & Passwords</p>
                    <p className="text-[11px] text-[#7a6f60] truncate">Approve, block, or reset pass</p>
                  </div>
                </div>
                <ArrowUpRight className="h-4 w-4 text-[#7a6f60] group-hover:text-[#1e382b] shrink-0" />
              </Link>
            </div>
          </div>

          {/* Card 3: Split 2-Column Owner Summary */}
          <div
            className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-3.5 sm:p-4 grid grid-cols-1 sm:grid-cols-2 divide-y sm:divide-y-0 sm:divide-x divide-[#e5ded4] shadow-2xs hover:shadow-sm hover:border-[#d6cec3] transition-all duration-500 animate-overview-in"
            style={{ animationDelay: "350ms" }}
          >
            <div className="pb-2.5 sm:pb-0 sm:pr-4 min-w-0">
              <p className="font-serif text-lg sm:text-xl text-[#1f2421] font-normal leading-tight">
                {overviewData?.totalHalls || 0} Registered Hall{(overviewData?.totalHalls || 0) === 1 ? "" : "s"}
              </p>
              <p className="text-[11px] text-[#7a6f60] font-normal mt-0.5">
                {overviewData?.approvedHalls || 0} active · {overviewData?.pendingHalls || 0} pending
              </p>
            </div>
            <div className="pt-2.5 sm:pt-0 sm:pl-5 min-w-0">
              <p className="font-serif text-lg sm:text-xl text-[#1f2421] font-normal leading-tight">
                {approvedOwners} Verified Partner{approvedOwners === 1 ? "" : "s"}
              </p>
              <p className="text-[11px] text-[#7a6f60] font-normal mt-0.5">
                {pendingOwners} pending verification · {blockedOwners} deactivated
              </p>
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (5 COLS) */}
        <div className="lg:col-span-5 min-w-0 space-y-3 flex flex-col">
          {/* Card 1: PLATFORM STATUS (Deep Racing Green with Amber button matching Owner's TODAY Card) */}
          <div
            className="rounded-2xl bg-[#1e382b] text-white p-3.5 sm:p-4 space-y-2.5 shadow-sm hover:shadow-md transition-all duration-500 animate-overview-in"
            style={{ animationDelay: "190ms" }}
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] tracking-widest font-bold uppercase text-[#c28e36]">
                SYSTEM HEALTH
              </span>
              <span className="inline-flex items-center gap-1.5 text-[10px] font-medium text-white/80">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                Operational
              </span>
            </div>

            <div className="space-y-2.5">
              <div>
                <h3 className="font-serif text-xl sm:text-2xl text-white leading-tight font-normal">
                  {pendingOwners > 0
                    ? `${pendingOwners} Pending Approval`
                    : "All Owners Verified"}
                </h3>
                <p className="text-xs text-white/70 font-normal mt-0.5">
                  PostgreSQL & Auth Services Online · Instant Owner Portal Control
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] text-white">
                  {approvedOwners} Active Owners
                </span>
                <span className="rounded-full border border-white/20 bg-white/10 px-2.5 py-0.5 text-[11px] text-white">
                  {totalOwners} Total Registered
                </span>
              </div>

              <Link
                href="/super-admin/owners"
                className="flex items-center justify-center gap-1.5 w-full text-center rounded-xl bg-[#c28e36] hover:bg-[#b07d2c] text-[#1f2421] font-bold py-2 text-xs sm:text-sm transition-all duration-200 hover:-translate-y-0.5 active:scale-[0.98] shadow-xs"
              >
                <span>Open owners directory</span>
                <ArrowUpRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          </div>

          {/* Card 2: Recent Registered Owners (Matches Owner's Upcoming Card) */}
          <div
            className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-3.5 sm:p-4 space-y-2.5 shadow-2xs hover:shadow-sm hover:border-[#d6cec3] transition-all duration-500 flex-1 flex flex-col animate-overview-in"
            style={{ animationDelay: "300ms" }}
          >
            <div className="flex items-center justify-between">
              <div>
                <h3 className="font-serif text-lg text-[#1f2421] font-normal leading-tight">
                  Recent Owners
                </h3>
                <p className="text-[11px] text-[#7a6f60] font-normal">
                  Credentials & quick status control
                </p>
              </div>
              <Link
                href="/super-admin/owners"
                className="text-xs font-bold text-[#1f2421] underline hover:text-[#1e382b] transition-colors"
              >
                All owners
              </Link>
            </div>

            <div className="border-t border-[#e5ded4]" />

            <div className={recentOwners.length > 0 ? "space-y-2 flex-1 flex flex-col justify-start" : "flex-1 flex flex-col justify-center"}>
              {ownersLoading ? (
                <div className="py-8 flex justify-center">
                  <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#1e382b] border-t-transparent" />
                </div>
              ) : recentOwners.length > 0 ? (
                recentOwners.map((owner, idx) => {
                  const isActive = owner.status === "APPROVED";
                  const isBlocked = owner.status === "BLOCKED";

                  return (
                    <div
                      key={owner.id}
                      className="flex items-center justify-between gap-2.5 p-1.5 -mx-1.5 rounded-xl hover:bg-white/80 transition-all duration-300 animate-overview-in"
                      style={{ animationDelay: `${360 + idx * 70}ms` }}
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        <div className="w-10 h-10 rounded-xl border border-[#e5ded4] bg-white flex items-center justify-center shrink-0 shadow-2xs font-serif text-sm font-bold text-[#1e382b]">
                          {owner.name ? owner.name.charAt(0).toUpperCase() : <Users className="h-4 w-4" />}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-xs sm:text-sm font-bold text-[#1f2421] truncate">
                              {owner.name}
                            </p>
                            <span
                              className={`rounded-full px-1.5 py-0.2 text-[9px] font-bold border ${
                                isActive
                                  ? "border-[#cce5d6] bg-[#eaf5ef] text-[#1e382b]"
                                  : isBlocked
                                  ? "border-rose-200 bg-rose-50 text-rose-700"
                                  : "border-amber-200 bg-amber-50 text-amber-800"
                              }`}
                            >
                              {isActive ? "Active" : isBlocked ? "Blocked" : "Pending"}
                            </span>
                          </div>
                          <p className="text-[11px] text-[#7a6f60] font-mono truncate">
                            {owner.email}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          onClick={() => {
                            setResetModalOwner(owner);
                            setNewPassword("");
                            setResetSuccessMsg(null);
                          }}
                          title="Reset Owner Password"
                          className="rounded-lg border border-[#d6cec3] bg-white hover:bg-[#ebe3d7] p-1.5 text-[#7a6f60] hover:text-[#1f2421] transition cursor-pointer"
                        >
                          <KeyRound className="h-3.5 w-3.5 text-[#c28e36]" />
                        </button>

                        {isActive ? (
                          <button
                            onClick={() => statusMutation.mutate({ id: owner.id, status: "BLOCKED" })}
                            title="Deactivate / Block Account"
                            className="rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 p-1.5 text-rose-700 transition cursor-pointer"
                          >
                            <Ban className="h-3.5 w-3.5" />
                          </button>
                        ) : (
                          <button
                            onClick={() => statusMutation.mutate({ id: owner.id, status: "APPROVED" })}
                            title="Activate Account"
                            className="rounded-lg border border-[#cce5d6] bg-[#eaf5ef] hover:bg-[#d6ede0] p-1.5 text-[#1e382b] transition cursor-pointer"
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })
              ) : (
                <div className="py-6 text-center space-y-1.5">
                  <div className="mx-auto h-8 w-8 rounded-full bg-[#ebe3d7]/70 flex items-center justify-center text-[#7a6f60]">
                    <Sparkles className="h-4 w-4" />
                  </div>
                  <p className="text-xs font-medium text-[#7a6f60]">No hall owners registered yet.</p>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* Reset Password Modal (Editorial Owner Styling) */}
      <Modal
        isOpen={!!resetModalOwner}
        onClose={() => setResetModalOwner(null)}
        title={`Reset Password: ${resetModalOwner?.name || "Hall Owner"}`}
      >
        <form onSubmit={handleResetSubmit} className="space-y-4 font-sans">
          <div className="rounded-xl bg-[#faf7f2] p-3 border border-[#e5ded4] text-xs text-[#7a6f60] space-y-1">
            <p>
              <span className="font-bold text-[#1f2421]">Email:</span>{" "}
              <span className="font-mono">{resetModalOwner?.email}</span>
            </p>
            <p>
              <span className="font-bold text-[#1f2421]">Phone:</span>{" "}
              <span className="font-mono">{resetModalOwner?.phone || "N/A"}</span>
            </p>
          </div>

          {resetSuccessMsg && (
            <div className="rounded-xl bg-[#eaf5ef] border border-[#cce5d6] p-3 text-xs text-[#1e382b] font-medium flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 text-[#1e382b] shrink-0 mt-0.5" />
              <span>{resetSuccessMsg}</span>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-[#1f2421]">New Password</label>
              <button
                type="button"
                onClick={handleGeneratePassword}
                className="text-[11px] font-bold text-[#1e382b] hover:underline cursor-pointer"
              >
                Generate Secure Password
              </button>
            </div>
            <div className="relative">
              <input
                type="text"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter or generate new password..."
                className="w-full rounded-xl border border-[#d6cec3] bg-white py-2.5 pl-3.5 pr-20 text-sm font-mono text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
              />
              {newPassword && (
                <button
                  type="button"
                  onClick={handleCopyPassword}
                  className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 rounded-md text-xs font-bold bg-[#faf7f2] hover:bg-[#ebe3d7] border border-[#e5ded4] text-[#1f2421] flex items-center gap-1 cursor-pointer"
                >
                  {copiedPass ? <Check className="h-3 w-3 text-[#1e382b]" /> : <Copy className="h-3 w-3" />}
                  <span>{copiedPass ? "Copied" : "Copy"}</span>
                </button>
              )}
            </div>
            <p className="text-[11px] text-[#7a6f60] mt-1">
              Minimum 6 characters. Previous active sessions will be revoked.
            </p>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#e5ded4]">
            <button
              type="button"
              onClick={() => setResetModalOwner(null)}
              className="rounded-lg border border-[#d6cec3] bg-white px-4 py-2 text-xs font-semibold text-[#1f2421] hover:bg-[#faf7f2] transition cursor-pointer"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={resetPasswordMutation.isPending || !newPassword}
              className="rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-4 py-2 text-xs font-semibold text-white disabled:opacity-50 transition cursor-pointer"
            >
              {resetPasswordMutation.isPending ? "Updating..." : "Update Password"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
