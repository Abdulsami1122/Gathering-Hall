"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ownerApi, Owner, OwnerAccessSummary } from "@/services/api/owner.api";
import { Modal } from "@/components/ui/modal";
import {
  Users,
  UserCheck,
  UserX,
  UserPlus,
  Activity,
  Search,
  RefreshCw,
  Ban,
  ShieldCheck,
  CheckCircle2,
  AlertCircle,
  ChevronLeft,
  ChevronRight,
  Building2,
  CalendarCheck,
  Mail,
  Phone,
  Infinity as InfinityIcon,
  Timer,
} from "lucide-react";

type Tab = "NEW" | "ACTIVE" | "BLOCKED" | "ALL";

const TABS: { id: Tab; label: string; countKey: keyof OwnerAccessSummary }[] = [
  { id: "NEW", label: "New sign-ups", countKey: "newSignups" },
  { id: "ACTIVE", label: "Active accounts", countKey: "active" },
  { id: "BLOCKED", label: "Blocked", countKey: "blocked" },
  { id: "ALL", label: "All owners", countKey: "total" },
];

const PAGE_SIZE = 10;
const TZ = "Asia/Karachi";

function timeAgo(iso?: string | null): string {
  if (!iso) return "Never";
  const diff = Date.now() - new Date(iso).getTime();
  const min = Math.floor(diff / 60000);
  if (min < 1) return "Just now";
  if (min < 60) return `${min} min ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} hr ago`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day} day${day === 1 ? "" : "s"} ago`;
  return new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, day: "2-digit", month: "short", year: "numeric" });
}

const shortDate = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, day: "2-digit", month: "short", year: "numeric" }) : "—";

function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: () => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-50 ${
        checked ? "bg-[#1e382b]" : "bg-[#d6cec3]"
      }`}
    >
      <span
        className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-[22px]" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

function TrialBadge({ o }: { o: Owner }) {
  const st = o.trialStatus || "NOT_STARTED";
  const cls =
    st === "ACTIVE"
      ? "bg-emerald-50 text-emerald-700 border-emerald-200"
      : st === "EXPIRED"
      ? "bg-rose-50 text-rose-700 border-rose-200"
      : "bg-[#f3eee6] text-[#7a6f60] border-[#e5ded4]";
  const dot = st === "ACTIVE" ? "bg-emerald-500" : st === "EXPIRED" ? "bg-rose-500" : "bg-[#c9c0b3]";
  return (
    <div>
      <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${cls}`}>
        <span className={`h-1.5 w-1.5 rounded-full ${dot}`} />
        {st === "ACTIVE" ? "Active" : st === "EXPIRED" ? "Expired" : "Not started"}
      </span>
      <p className="mt-1 text-[11px] text-[#7a6f60] leading-snug">
        {o.trialDurationDays ?? 7} days
        {st === "ACTIVE" && o.trialDaysLeft ? ` · ${o.trialDaysLeft} left` : ""}
        {st !== "NOT_STARTED" && o.trialEndsAt ? (
          <>
            <br />
            {st === "ACTIVE" ? "Ends" : "Ended"} {shortDate(o.trialEndsAt)}
          </>
        ) : (
          <>
            <br />
            Starts at first sign-in
          </>
        )}
      </p>
    </div>
  );
}

export default function OwnerAccessPage() {
  const queryClient = useQueryClient();
  const [tab, setTab] = useState<Tab>("NEW");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [confirm, setConfirm] = useState<{ owner: Owner; action: "block" | "unblock" } | null>(null);
  const [lifetime, setLifetime] = useState<{ owner: Owner; enable: boolean } | null>(null);
  const [notes, setNotes] = useState("");
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const notify = (type: "success" | "error", text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 5000);
  };

  const { data: summary, refetch: refetchSummary } = useQuery<OwnerAccessSummary>({
    queryKey: ["owner-access-summary"],
    queryFn: async () => ((await ownerApi.getSummary()) as any).summary,
    refetchInterval: 30000,
  });

  const {
    data: list,
    isLoading,
    isFetching,
    refetch: refetchList,
  } = useQuery({
    queryKey: ["owner-access-list", tab, search, page],
    queryFn: async () => {
      const res = await ownerApi.getAll({
        search: search.trim() || undefined,
        status: tab === "ACTIVE" ? "APPROVED" : tab === "BLOCKED" ? "BLOCKED" : undefined,
        newOnly: tab === "NEW" ? true : undefined,
        page,
        limit: PAGE_SIZE,
      });
      return res as { owners: Owner[]; pagination: { total: number; page: number; totalPages: number } };
    },
    refetchInterval: 30000,
  });

  const refreshAll = () =>
    ["owner-access-summary", "owner-access-list", "admin-owners", "admin-recent-owners", "super-admin-overview"].forEach((key) =>
      queryClient.invalidateQueries({ queryKey: [key] })
    );

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "APPROVED" | "BLOCKED" }) => ownerApi.updateStatus(id, status),
    onSuccess: (_r, vars) => {
      refreshAll();
      notify(
        "success",
        vars.status === "BLOCKED"
          ? "Owner blocked. They have been signed out and can no longer log in."
          : "Owner unblocked. They can sign in again."
      );
      setConfirm(null);
    },
    onError: (err: any) => {
      notify("error", err?.message || "Failed to update owner status.");
      setConfirm(null);
    },
  });

  const lifetimeMutation = useMutation({
    mutationFn: ({ id, enabled, notes }: { id: string; enabled: boolean; notes?: string }) =>
      ownerApi.setLifetimeAccess(id, enabled, notes),
    onSuccess: (_r, vars) => {
      refreshAll();
      notify(
        "success",
        vars.enabled
          ? "Lifetime / All-Time Access enabled. The owner's full access is restored immediately."
          : "Lifetime / All-Time Access disabled."
      );
      setLifetime(null);
      setNotes("");
    },
    onError: (err: any) => {
      notify("error", err?.message || "Failed to update lifetime access.");
      setLifetime(null);
    },
  });

  const owners = list?.owners ?? [];
  const pagination = list?.pagination;

  const switchTab = (t: Tab) => {
    setTab(t);
    setPage(1);
  };
  const refresh = () => {
    refetchSummary();
    refetchList();
  };

  const stats = [
    { label: "Total owners", value: summary?.total, icon: Users, tone: "text-[#1f2421]", bg: "bg-white" },
    { label: "Active accounts", value: summary?.active, icon: UserCheck, tone: "text-emerald-700", bg: "bg-emerald-50" },
    { label: "Blocked", value: summary?.blocked, icon: UserX, tone: "text-rose-700", bg: "bg-rose-50" },
    { label: "New sign-ups (7 days)", value: summary?.newSignups, icon: UserPlus, tone: "text-amber-700", bg: "bg-amber-50" },
    {
      label: "Logged in (7 days)",
      value: summary?.recentlyActive,
      sub: summary ? `${summary.inactive} inactive` : undefined,
      icon: Activity,
      tone: "text-sky-700",
      bg: "bg-sky-50",
    },
  ];

  return (
    <div className="space-y-5 max-w-7xl">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl sm:text-3xl text-[#1f2421] font-normal tracking-tight">Owner Access</h1>
          <p className="text-sm text-[#7a6f60] mt-1">
            See each owner's free trial and subscription, turn Lifetime / All-Time Access on after payment, and block or unblock accounts.
          </p>
        </div>
        <button
          type="button"
          onClick={refresh}
          className="inline-flex items-center gap-2 self-start rounded-lg border border-[#d6cec3] bg-white hover:bg-[#faf7f2] px-3.5 py-2 text-xs font-semibold text-[#1f2421] cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {banner && (
        <div
          className={`flex items-start gap-2.5 rounded-xl px-4 py-3 text-sm font-medium border ${
            banner.type === "success"
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : "bg-rose-50 text-rose-800 border-rose-200"
          }`}
        >
          {banner.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 mt-0.5 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 mt-0.5 text-rose-600 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-4 shadow-2xs">
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-semibold text-[#7a6f60] leading-tight">{s.label}</p>
              <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${s.bg} border border-[#e5ded4]`}>
                <s.icon className={`h-3.5 w-3.5 ${s.tone}`} />
              </span>
            </div>
            <p className={`mt-2 text-2xl font-semibold leading-none ${s.tone}`}>{s.value === undefined ? "—" : s.value}</p>
            {s.sub && <p className="mt-1 text-[11px] text-[#7a6f60]">{s.sub}</p>}
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-[#e5ded4] bg-white shadow-2xs overflow-hidden">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-[#efe9e0] bg-[#fcfaf7]">
          <div className="flex items-center gap-1 overflow-x-auto [scrollbar-width:none]">
            {TABS.map((t) => {
              const count = summary ? (summary[t.countKey] as number) : null;
              const active = tab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => switchTab(t.id)}
                  className={`inline-flex items-center gap-2 whitespace-nowrap rounded-lg px-3 py-2 text-xs font-semibold transition cursor-pointer ${
                    active ? "bg-[#1e382b] text-white" : "text-[#7a6f60] hover:text-[#1f2421] hover:bg-[#ebe3d7]/50"
                  }`}
                >
                  {t.label}
                  {count !== null && (
                    <span className={`rounded-full px-1.5 py-px text-[10px] font-bold ${active ? "bg-white/20 text-white" : "bg-[#ebe3d7] text-[#5c5449]"}`}>
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="relative w-full lg:w-72">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[#a89f92]" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search name, email or phone"
              className="w-full rounded-lg border border-[#d6cec3] bg-white py-2 pl-9 pr-3 text-xs text-[#1f2421] placeholder:text-[#a89f92] focus:border-[#1e382b] focus:ring-2 focus:ring-[#1e382b]/10 focus:outline-none"
            />
          </div>
        </div>

        {isLoading ? (
          <div className="py-16 flex justify-center">
            <div className="h-7 w-7 animate-spin rounded-full border-[3px] border-[#1e382b] border-t-transparent" />
          </div>
        ) : owners.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#f3eee6] text-[#7a6f60]">
              <Users className="h-6 w-6" />
            </div>
            <h4 className="mt-3 text-base font-semibold text-[#1f2421]">
              {tab === "NEW" ? "No new sign-ups in the last 7 days" : "No owners found"}
            </h4>
            <p className="mt-1 text-sm text-[#7a6f60]">
              {search ? "Try a different search." : "New owner registrations will appear here automatically."}
            </p>
          </div>
        ) : (
          <>
            <div className="hidden lg:grid grid-cols-12 gap-4 px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#9a8f80] border-b border-[#efe9e0]">
              <div className="col-span-3">Owner</div>
              <div className="col-span-2">Hall</div>
              <div className="col-span-2">Free trial</div>
              <div className="col-span-2">Subscription</div>
              <div className="col-span-1">Lifetime</div>
              <div className="col-span-2 text-right">Account</div>
            </div>

            <ul className="divide-y divide-[#efe9e0]">
              {owners.map((o) => {
                const blocked = o.status === "BLOCKED";
                const active = o.status === "APPROVED";
                const lifetimeOn = Boolean(o.isLifetimeAccess);
                return (
                  <li key={o.id} className="grid grid-cols-1 lg:grid-cols-12 gap-3 lg:gap-4 px-5 py-4 items-start hover:bg-[#fcfaf7] transition">
                    {/* Owner */}
                    <div className="lg:col-span-3 flex items-center gap-3 min-w-0">
                      <div
                        className={`h-10 w-10 shrink-0 rounded-full flex items-center justify-center text-sm font-semibold uppercase ${
                          blocked ? "bg-rose-100 text-rose-700" : "bg-[#1e382b] text-white"
                        }`}
                      >
                        {o.name?.charAt(0) || "?"}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-[#1f2421] truncate">{o.name}</p>
                          {o.isNew && (
                            <span className="rounded-full bg-amber-100 border border-amber-200 px-1.5 py-px text-[10px] font-bold text-amber-800">NEW</span>
                          )}
                        </div>
                        <p className="text-xs text-[#7a6f60] truncate flex items-center gap-1 mt-0.5">
                          <Mail className="h-3 w-3 shrink-0" />
                          {o.email}
                        </p>
                        {o.phone && (
                          <p className="text-xs text-[#7a6f60] truncate flex items-center gap-1 mt-0.5">
                            <Phone className="h-3 w-3 shrink-0" />
                            {o.phone}
                          </p>
                        )}
                        <p className="text-[11px] text-[#9a8f80] mt-1">
                          Signed up {timeAgo(o.createdAt)} · Last login {timeAgo(o.lastLoginAt)}
                        </p>
                      </div>
                    </div>

                    {/* Hall */}
                    <div className="lg:col-span-2 min-w-0">
                      <p className="lg:hidden text-[10px] font-bold uppercase tracking-wider text-[#9a8f80] mb-0.5">Hall</p>
                      <p className="text-sm font-medium text-[#1f2421] flex items-center gap-1.5 min-w-0">
                        <Building2 className="h-3.5 w-3.5 shrink-0 text-[#7a6f60]" />
                        <span className="truncate">{o.hallName || <span className="text-[#9a8f80] font-normal">No hall yet</span>}</span>
                      </p>
                      <p className="text-[11px] text-[#7a6f60] mt-1 flex items-center gap-1">
                        <CalendarCheck className="h-3 w-3" />
                        {o.bookingsCount ?? 0} booking{(o.bookingsCount ?? 0) === 1 ? "" : "s"}
                      </p>
                    </div>

                    {/* Trial */}
                    <div className="lg:col-span-2">
                      <p className="lg:hidden text-[10px] font-bold uppercase tracking-wider text-[#9a8f80] mb-0.5">Free trial</p>
                      <TrialBadge o={o} />
                    </div>

                    {/* Subscription */}
                    <div className="lg:col-span-2">
                      <p className="lg:hidden text-[10px] font-bold uppercase tracking-wider text-[#9a8f80] mb-0.5">Subscription</p>
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                          lifetimeOn
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : "bg-[#f3eee6] text-[#7a6f60] border-[#e5ded4]"
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${lifetimeOn ? "bg-emerald-500" : "bg-[#c9c0b3]"}`} />
                        {lifetimeOn ? "Activated" : "Not activated"}
                      </span>
                      <p className="mt-1 text-[11px] text-[#7a6f60] leading-snug">
                        {lifetimeOn ? (
                          <>
                            Lifetime access
                            {o.lifetimeGrantedAt ? ` since ${shortDate(o.lifetimeGrantedAt)}` : ""}
                            {o.lifetimeNotes ? (
                              <>
                                <br />
                                <span className="text-[#9a8f80]" title={o.lifetimeNotes}>Ref: {o.lifetimeNotes.length > 28 ? `${o.lifetimeNotes.slice(0, 28)}…` : o.lifetimeNotes}</span>
                              </>
                            ) : null}
                          </>
                        ) : o.accessRestricted ? (
                          "Read-only (trial ended)"
                        ) : (
                          "Awaiting payment"
                        )}
                      </p>
                    </div>

                    {/* Lifetime toggle */}
                    <div className="lg:col-span-1 flex lg:flex-col items-center lg:items-start gap-3 lg:gap-1.5">
                      <p className="lg:hidden text-[10px] font-bold uppercase tracking-wider text-[#9a8f80]">Lifetime / All-Time Access</p>
                      <Switch
                        checked={lifetimeOn}
                        label={`Lifetime / All-Time Access for ${o.name}`}
                        disabled={lifetimeMutation.isPending}
                        onChange={() => {
                          setNotes("");
                          setLifetime({ owner: o, enable: !lifetimeOn });
                        }}
                      />
                      <span className={`text-[11px] font-bold ${lifetimeOn ? "text-emerald-700" : "text-[#9a8f80]"}`}>{lifetimeOn ? "ON" : "OFF"}</span>
                    </div>

                    {/* Account */}
                    <div className="lg:col-span-2 flex lg:flex-col lg:items-end items-center justify-between gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
                          active
                            ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                            : blocked
                            ? "bg-rose-50 text-rose-700 border-rose-200"
                            : "bg-amber-50 text-amber-800 border-amber-200"
                        }`}
                      >
                        <span className={`h-1.5 w-1.5 rounded-full ${active ? "bg-emerald-500" : blocked ? "bg-rose-500" : "bg-amber-500"}`} />
                        {active ? "Active" : blocked ? "Blocked" : o.status}
                      </span>
                      {blocked ? (
                        <button
                          type="button"
                          onClick={() => setConfirm({ owner: o, action: "unblock" })}
                          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 text-xs font-semibold text-white cursor-pointer active:scale-[0.98]"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                          Unblock
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirm({ owner: o, action: "block" })}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white hover:bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 cursor-pointer active:scale-[0.98]"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          Block
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>

            {pagination && pagination.totalPages > 1 && (
              <div className="flex items-center justify-between px-5 py-3 border-t border-[#efe9e0] bg-[#fcfaf7] text-xs text-[#7a6f60]">
                <span>
                  Page {pagination.page} of {pagination.totalPages} · {pagination.total} owners
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#d6cec3] bg-white hover:bg-[#faf7f2] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    aria-label="Previous page"
                  >
                    <ChevronLeft className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={page >= pagination.totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-[#d6cec3] bg-white hover:bg-[#faf7f2] disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                    aria-label="Next page"
                  >
                    <ChevronRight className="h-4 w-4" />
                  </button>
                </div>
              </div>
            )}
          </>
        )}
      </div>

      {/* Block / unblock */}
      <Modal isOpen={!!confirm} onClose={() => setConfirm(null)} maxWidth="max-w-sm">
        {confirm && (
          <div className="space-y-4 text-center">
            <div
              className={`mx-auto flex h-12 w-12 items-center justify-center rounded-full border ${
                confirm.action === "block" ? "bg-rose-50 border-rose-200 text-rose-600" : "bg-emerald-50 border-emerald-200 text-emerald-600"
              }`}
            >
              {confirm.action === "block" ? <Ban className="h-5 w-5" /> : <ShieldCheck className="h-5 w-5" />}
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#1f2421]">
                {confirm.action === "block" ? "Block" : "Unblock"} {confirm.owner.name}?
              </h3>
              <p className="mt-1 text-sm text-[#7a6f60]">
                {confirm.action === "block"
                  ? "They will be signed out immediately and cannot log in. Their staff accounts lose access too. Their data is kept."
                  : "They will be able to sign in again and use their dashboard."}
              </p>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirm(null)}
                className="flex-1 rounded-lg border border-[#d6cec3] bg-white px-4 py-2.5 text-sm font-semibold text-[#1f2421] hover:bg-[#f3eee6] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={statusMutation.isPending}
                onClick={() => statusMutation.mutate({ id: confirm.owner.id, status: confirm.action === "block" ? "BLOCKED" : "APPROVED" })}
                className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60 ${
                  confirm.action === "block" ? "bg-rose-600 hover:bg-rose-700" : "bg-emerald-700 hover:bg-emerald-800"
                }`}
              >
                {statusMutation.isPending ? "Saving…" : confirm.action === "block" ? "Block owner" : "Unblock owner"}
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Lifetime / All-Time Access */}
      <Modal isOpen={!!lifetime} onClose={() => setLifetime(null)} maxWidth="max-w-md">
        {lifetime && (
          <div className="space-y-4">
            <div className="flex items-center gap-3">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border ${
                  lifetime.enable ? "bg-emerald-50 border-emerald-200 text-emerald-700" : "bg-amber-50 border-amber-200 text-amber-700"
                }`}
              >
                {lifetime.enable ? <InfinityIcon className="h-5 w-5" /> : <Timer className="h-5 w-5" />}
              </div>
              <div>
                <h3 className="text-base font-semibold text-[#1f2421]">
                  {lifetime.enable ? "Enable" : "Disable"} Lifetime / All-Time Access
                </h3>
                <p className="text-xs text-[#7a6f60]">
                  {lifetime.owner.name}
                  {lifetime.owner.hallName ? ` · ${lifetime.owner.hallName}` : ""}
                </p>
              </div>
            </div>

            {lifetime.enable ? (
              <>
                <ul className="space-y-1.5 rounded-xl border border-[#e5ded4] bg-[#faf7f2] p-3.5 text-sm text-[#4b5563]">
                  <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-emerald-600" />Full access is restored immediately, including their staff.</li>
                  <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-emerald-600" />The trial countdown and the expired alert disappear.</li>
                  <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-emerald-600" />Original trial dates are kept and the trial never restarts.</li>
                  <li className="flex gap-2"><CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0 text-emerald-600" />It stays on until you turn it off.</li>
                </ul>
                <div>
                  <label className="block text-xs font-semibold text-[#1f2421] mb-1.5">Payment reference / notes (optional)</label>
                  <input
                    type="text"
                    maxLength={500}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="e.g. JazzCash TXN 123456, paid 09 Dec"
                    className="w-full rounded-lg border border-[#d6cec3] bg-white px-3 py-2.5 text-sm text-[#1f2421] placeholder:text-[#a89f92] focus:border-[#1e382b] focus:ring-2 focus:ring-[#1e382b]/10 focus:outline-none"
                  />
                  <p className="mt-1 text-[11px] text-[#7a6f60]">Saved with the date and your name.</p>
                </div>
              </>
            ) : (
              <p className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-sm text-amber-900">
                {lifetime.owner.trialStatus === "EXPIRED"
                  ? "Their free trial already ended, so they go back to read-only: they can sign in and view everything, but not create or change anything."
                  : "Their account goes back to the normal free-trial rules. Nothing is deleted."}
              </p>
            )}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setLifetime(null)}
                className="flex-1 rounded-lg border border-[#d6cec3] bg-white px-4 py-2.5 text-sm font-semibold text-[#1f2421] hover:bg-[#f3eee6] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={lifetimeMutation.isPending}
                onClick={() => lifetimeMutation.mutate({ id: lifetime.owner.id, enabled: lifetime.enable, notes: notes.trim() || undefined })}
                className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60 ${
                  lifetime.enable ? "bg-emerald-700 hover:bg-emerald-800" : "bg-amber-600 hover:bg-amber-700"
                }`}
              >
                {lifetimeMutation.isPending ? "Saving…" : lifetime.enable ? "Enable access" : "Disable access"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
