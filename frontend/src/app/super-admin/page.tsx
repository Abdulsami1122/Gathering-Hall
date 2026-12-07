"use client";

import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { format } from "date-fns";
import { reportApi, SuperAdminOverview } from "@/services/api/report.api";
import { ownerApi, Owner } from "@/services/api/owner.api";
import { ownerPaymentApi, OwnerPayment, OwnerPaymentSummary, formatPKR, formatPaidOn } from "@/services/api/owner-payment.api";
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
  UserCheck,
  UserX,
  Wallet,
  UserPlus,
  ShieldCheck,
  AlertCircle,
} from "lucide-react";

export default function SuperAdminOverviewPage() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [resetModalOwner, setResetModalOwner] = useState<Owner | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [resetSuccessMsg, setResetSuccessMsg] = useState<string | null>(null);
  const [resetError, setResetError] = useState<string | null>(null);
  const [copiedPass, setCopiedPass] = useState(false);

  const { data: overviewData, isLoading: overviewLoading } = useQuery<SuperAdminOverview>({
    queryKey: ["super-admin-overview"],
    queryFn: async () => (await reportApi.getOverview()) as SuperAdminOverview,
  });

  const { data: ownersData, isLoading: ownersLoading } = useQuery({
    queryKey: ["admin-recent-owners"],
    queryFn: async () => {
      const res = await ownerApi.getAll({ limit: 6 });
      return res as { owners: Owner[]; pagination: { total: number } };
    },
  });

  const { data: paySummary } = useQuery<OwnerPaymentSummary>({
    queryKey: ["owner-payments-summary"],
    queryFn: async () => ((await ownerPaymentApi.summary()) as { summary: OwnerPaymentSummary }).summary,
  });
  const { data: recentPayments = [] } = useQuery<OwnerPayment[]>({
    queryKey: ["owner-payments", "recent"],
    queryFn: async () => ((await ownerPaymentApi.list({ limit: 6 })) as { payments: OwnerPayment[] }).payments,
  });

  const refreshOwners = () => {
    ["admin-recent-owners", "super-admin-overview", "admin-owners", "owner-access-summary", "owner-access-list"].forEach(
      (key) => queryClient.invalidateQueries({ queryKey: [key] })
    );
  };

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "APPROVED" | "BLOCKED" }) =>
      ownerApi.updateStatus(id, status),
    onSuccess: refreshOwners,
  });

  const resetPasswordMutation = useMutation({
    mutationFn: ({ id, pass }: { id: string; pass: string }) => ownerApi.resetPassword(id, pass),
    onSuccess: () => {
      setResetError(null);
      setResetSuccessMsg("Password updated. Share the new password with the owner — their old sessions were ended.");
      queryClient.invalidateQueries({ queryKey: ["admin-recent-owners"] });
    },
    onError: (err: any) => {
      setResetSuccessMsg(null);
      setResetError(err?.message || "Failed to reset password.");
    },
  });

  const handleGeneratePassword = () => {
    const chars = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789";
    const bytes = new Uint32Array(10);
    crypto.getRandomValues(bytes);
    setNewPassword(Array.from(bytes, (b) => chars[b % chars.length]).join("") + "7");
    setCopiedPass(false);
  };

  const handleCopyPassword = () => {
    if (!newPassword) return;
    navigator.clipboard.writeText(newPassword);
    setCopiedPass(true);
    setTimeout(() => setCopiedPass(false), 2000);
  };

  const handleResetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetModalOwner || !newPassword) return;
    setResetSuccessMsg(null);
    setResetError(null);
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
  const activeOwners = overviewData?.approvedOwners || 0;
  const blockedOwners = overviewData?.blockedOwners ?? Math.max(0, totalOwners - activeOwners);
  const activePct = totalOwners > 0 ? Math.round((activeOwners / totalOwners) * 100) : 0;
  const recentOwners = ownersData?.owners || [];

  const kpis = [
    { label: "Total owners", value: totalOwners, icon: Users, tone: "text-[#1f2421]", chip: "bg-[#ebe3d7]" },
    { label: "Active owners", value: activeOwners, icon: UserCheck, tone: "text-emerald-700", chip: "bg-emerald-50" },
    { label: "Blocked owners", value: blockedOwners, icon: UserX, tone: "text-rose-700", chip: "bg-rose-50" },
  ];

  return (
    <div className="space-y-4 sm:space-y-5 max-w-7xl font-sans">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#7a6f60]">
            {format(new Date(), "EEEE, d MMMM yyyy")} · Super Admin
          </p>
          <h1 className="font-serif text-2xl sm:text-3xl text-[#1f2421] tracking-tight font-normal leading-tight truncate">
            Welcome back, {user?.name || "Administrator"}
          </h1>
          <p className="text-xs sm:text-sm text-[#7a6f60] mt-0.5">
            {activeOwners} active owner{activeOwners === 1 ? "" : "s"}
            {blockedOwners > 0 ? ` · ${blockedOwners} blocked` : ""}
          </p>
        </div>

        <div className="grid grid-cols-2 sm:flex items-center gap-2 shrink-0">
          <Link
            href="/super-admin/settings"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#d6cec3] bg-white hover:bg-[#faf7f2] px-3.5 py-2.5 text-xs font-semibold text-[#1f2421] transition shadow-2xs"
          >
            <Settings className="h-3.5 w-3.5 text-[#7a6f60]" />
            Settings
          </Link>
          <Link
            href="/super-admin/owners?action=new"
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-3.5 py-2.5 text-xs font-semibold text-white transition shadow-xs active:scale-[0.98]"
          >
            <Plus className="h-3.5 w-3.5" />
            New owner
          </Link>
        </div>
      </div>

      {/* KPI tiles */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        {kpis.map((k) => (
          <div key={k.label} className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-3.5 sm:p-4 shadow-2xs min-w-0">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold text-[#7a6f60] leading-tight">{k.label}</p>
              <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#e5ded4] ${k.chip}`}>
                <k.icon className={`h-3.5 w-3.5 ${k.tone}`} />
              </span>
            </div>
            <p className={`mt-2 font-semibold leading-none truncate ${k.tone} text-2xl`}>
              {k.value}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        {/* Left column */}
        <div className="lg:col-span-5 min-w-0 space-y-4">
          {/* Owner status */}
          <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-4 sm:p-5 shadow-2xs">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-serif text-lg text-[#1f2421] font-normal leading-tight">Owner accounts</h2>
                <p className="text-xs text-[#7a6f60] mt-0.5">Active vs blocked</p>
              </div>
              <span className="font-serif text-2xl text-[#1f2421] leading-none">{activePct}%</span>
            </div>

            <div className="my-3 h-2.5 w-full rounded-full overflow-hidden flex bg-rose-100">
              <div className="h-full bg-[#1e382b] transition-all duration-700" style={{ width: `${activePct}%` }} />
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <div className="rounded-xl bg-white border border-[#e5ded4] px-3 py-2.5">
                <p className="flex items-center gap-1.5 text-[#7a6f60]">
                  <span className="h-2 w-2 rounded-sm bg-[#1e382b]" /> Active
                </p>
                <p className="mt-0.5 text-base font-semibold text-[#1e382b]">{activeOwners}</p>
              </div>
              <div className="rounded-xl bg-white border border-[#e5ded4] px-3 py-2.5">
                <p className="flex items-center gap-1.5 text-[#7a6f60]">
                  <span className="h-2 w-2 rounded-sm bg-rose-400" /> Blocked
                </p>
                <p className="mt-0.5 text-base font-semibold text-rose-700">{blockedOwners}</p>
              </div>
            </div>
          </div>

          {/* Quick actions */}
          <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-4 sm:p-5 shadow-2xs space-y-3">
            <h2 className="font-serif text-lg text-[#1f2421] font-normal leading-tight">Quick actions</h2>
            <div className="grid grid-cols-1 gap-2.5">
              {[
                { href: "/super-admin/owners?action=new", icon: UserPlus, title: "Add hall owner", sub: "Create credentials & portal", tone: "bg-[#eaf5ef] border-[#cce5d6] text-[#1e382b]" },
                { href: "/super-admin/access", icon: ShieldCheck, title: "Owner access", sub: "New sign-ups, block & unblock", tone: "bg-[#fef8ed] border-[#f4dfb6] text-[#8a5d12]" },
                { href: "/super-admin/owners", icon: Users, title: "Owners directory", sub: "Edit details, reset passwords", tone: "bg-sky-50 border-sky-200 text-sky-700" },
              ].map((a) => (
                <Link
                  key={a.href}
                  href={a.href}
                  className="flex items-center justify-between gap-3 rounded-xl border border-[#e5ded4] bg-white hover:bg-[#ebe3d7]/40 p-3 transition group"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className={`h-9 w-9 rounded-lg border flex items-center justify-center shrink-0 ${a.tone}`}>
                      <a.icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#1f2421] truncate">{a.title}</p>
                      <p className="text-xs text-[#7a6f60] truncate">{a.sub}</p>
                    </div>
                  </div>
                  <ArrowUpRight className="h-4 w-4 text-[#7a6f60] group-hover:text-[#1e382b] shrink-0" />
                </Link>
              ))}
            </div>
          </div>
        </div>

        {/* Right column: recent owners + owner payments */}
        <div className="lg:col-span-7 min-w-0 flex flex-col gap-4">
          <div className="order-2 rounded-2xl border border-[#e5ded4] bg-white shadow-2xs overflow-hidden">
            <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-4 border-b border-[#efe9e0]">
              <div>
                <h2 className="font-serif text-lg text-[#1f2421] font-normal leading-tight">Latest sign-ups</h2>
                <p className="text-xs text-[#7a6f60] mt-0.5">Newest owners first — block or reset in one click</p>
              </div>
              <Link href="/super-admin/access" className="text-xs font-bold text-[#1e382b] hover:underline shrink-0">
                View all
              </Link>
            </div>

            {ownersLoading ? (
              <div className="py-12 flex justify-center">
                <div className="h-6 w-6 animate-spin rounded-full border-2 border-[#1e382b] border-t-transparent" />
              </div>
            ) : recentOwners.length === 0 ? (
              <div className="py-12 text-center">
                <div className="mx-auto h-10 w-10 rounded-full bg-[#ebe3d7]/70 flex items-center justify-center text-[#7a6f60]">
                  <Users className="h-5 w-5" />
                </div>
                <p className="mt-2 text-sm text-[#7a6f60]">No hall owners registered yet.</p>
              </div>
            ) : (
              <ul className="divide-y divide-[#efe9e0]">
                {recentOwners.map((owner) => {
                  const isActive = owner.status === "APPROVED";
                  return (
                    <li key={owner.id} className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3 hover:bg-[#fcfaf7] transition">
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={`h-10 w-10 shrink-0 rounded-full flex items-center justify-center text-sm font-semibold uppercase ${
                            isActive ? "bg-[#1e382b] text-white" : "bg-rose-100 text-rose-700"
                          }`}
                        >
                          {owner.name?.charAt(0) || "?"}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <p className="text-sm font-semibold text-[#1f2421] truncate max-w-[160px] sm:max-w-none">{owner.name}</p>
                            <span
                              className={`rounded-full px-1.5 py-px text-[10px] font-bold border ${
                                isActive
                                  ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                  : "border-rose-200 bg-rose-50 text-rose-700"
                              }`}
                            >
                              {isActive ? "Active" : "Blocked"}
                            </span>
                            {owner.isNew && (
                              <span className="rounded-full bg-amber-100 border border-amber-200 px-1.5 py-px text-[10px] font-bold text-amber-800">
                                NEW
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[#7a6f60] truncate">{owner.email}</p>
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setResetModalOwner(owner);
                            setNewPassword("");
                            setResetSuccessMsg(null);
                            setResetError(null);
                          }}
                          title="Reset owner password"
                          aria-label="Reset owner password"
                          className="h-9 w-9 flex items-center justify-center rounded-lg border border-[#d6cec3] bg-white hover:bg-[#ebe3d7] transition cursor-pointer"
                        >
                          <KeyRound className="h-4 w-4 text-[#c28e36]" />
                        </button>
                        {isActive ? (
                          <button
                            type="button"
                            disabled={statusMutation.isPending}
                            onClick={() => statusMutation.mutate({ id: owner.id, status: "BLOCKED" })}
                            title="Block owner"
                            aria-label="Block owner"
                            className="h-9 w-9 flex items-center justify-center rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 transition cursor-pointer disabled:opacity-50"
                          >
                            <Ban className="h-4 w-4" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={statusMutation.isPending}
                            onClick={() => statusMutation.mutate({ id: owner.id, status: "APPROVED" })}
                            title="Unblock owner"
                            aria-label="Unblock owner"
                            className="h-9 w-9 flex items-center justify-center rounded-lg border border-[#cce5d6] bg-[#eaf5ef] hover:bg-[#d6ede0] text-[#1e382b] transition cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {/* Owner payments (shown first) */}
          <div className="order-1 rounded-2xl border border-[#e5ded4] bg-white shadow-2xs overflow-hidden">
            <div className="flex items-start justify-between gap-3 px-4 sm:px-5 py-4 border-b border-[#efe9e0]">
              <div>
                <h2 className="font-serif text-lg text-[#1f2421] font-normal leading-tight">Owner payments</h2>
                <p className="text-xs text-[#7a6f60] mt-0.5">
                  Total received:{" "}
                  <span className="font-semibold text-[#1e382b]">{formatPKR(paySummary?.totalReceived ?? 0)}</span>
                </p>
              </div>
              <Link href="/super-admin/settings?tab=payments" className="text-xs font-bold text-[#1e382b] hover:underline shrink-0">
                Record payment
              </Link>
            </div>

            {recentPayments.length === 0 ? (
              <div className="py-10 text-center">
                <div className="mx-auto h-10 w-10 rounded-full bg-[#ebe3d7]/70 flex items-center justify-center text-[#7a6f60]">
                  <Wallet className="h-5 w-5" />
                </div>
                <p className="mt-2 text-sm text-[#7a6f60]">No owner payments recorded yet.</p>
              </div>
            ) : (
              <ul className="divide-y divide-[#efe9e0]">
                {recentPayments.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#1f2421] truncate">{p.ownerName}</p>
                      <p className="text-xs text-[#7a6f60]">{formatPaidOn(p.paidOn)}</p>
                    </div>
                    <p className="text-sm font-semibold text-[#1e382b] shrink-0">{formatPKR(p.amount)}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>

      {/* Reset password modal */}
      <Modal
        isOpen={!!resetModalOwner}
        onClose={() => setResetModalOwner(null)}
        title={`Reset password: ${resetModalOwner?.name || "Hall owner"}`}
      >
        <form onSubmit={handleResetSubmit} className="space-y-4">
          <div className="rounded-xl bg-white p-3 border border-[#e5ded4] text-xs text-[#7a6f60] space-y-1 break-all">
            <p><span className="font-bold text-[#1f2421]">Email:</span> {resetModalOwner?.email}</p>
            <p><span className="font-bold text-[#1f2421]">Phone:</span> {resetModalOwner?.phone || "N/A"}</p>
          </div>

          {resetSuccessMsg && (
            <div className="rounded-xl bg-[#eaf5ef] border border-[#cce5d6] p-3 text-xs text-[#1e382b] font-medium flex items-start gap-2">
              <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{resetSuccessMsg}</span>
            </div>
          )}
          {resetError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800 font-medium flex items-start gap-2">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>{resetError}</span>
            </div>
          )}

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold text-[#1f2421]">New password</label>
              <button type="button" onClick={handleGeneratePassword} className="text-[11px] font-bold text-[#1e382b] hover:underline cursor-pointer">
                Generate secure password
              </button>
            </div>
            <div className="relative">
              <input
                type="text"
                required
                minLength={6}
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                placeholder="Enter or generate a password"
                className="w-full rounded-xl border border-[#d6cec3] bg-white py-2.5 pl-3.5 pr-20 text-sm font-mono text-[#1f2421] focus:border-[#1e382b] focus:outline-none"
              />
              {newPassword && (
                <button
                  type="button"
                  onClick={handleCopyPassword}
                  className="absolute right-2 top-1/2 -translate-y-1/2 px-2 py-1 rounded-md text-xs font-bold bg-[#faf7f2] hover:bg-[#ebe3d7] border border-[#e5ded4] text-[#1f2421] flex items-center gap-1 cursor-pointer"
                >
                  {copiedPass ? <Check className="h-3 w-3 text-[#1e382b]" /> : <Copy className="h-3 w-3" />}
                  {copiedPass ? "Copied" : "Copy"}
                </button>
              )}
            </div>
            <p className="text-[11px] text-[#7a6f60] mt-1">Their active sessions will be ended.</p>
          </div>

          <div className="flex justify-end gap-2 pt-3 border-t border-[#e5ded4]">
            <button type="button" onClick={() => setResetModalOwner(null)} className="rounded-lg border border-[#d6cec3] bg-white px-4 py-2.5 text-xs font-semibold text-[#1f2421] hover:bg-[#faf7f2] cursor-pointer">
              Close
            </button>
            <button
              type="submit"
              disabled={resetPasswordMutation.isPending || !newPassword}
              className="rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-4 py-2.5 text-xs font-semibold text-white disabled:opacity-50 cursor-pointer"
            >
              {resetPasswordMutation.isPending ? "Updating…" : "Update password"}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
