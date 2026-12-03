"use client";

import React, { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { staffApi, StaffMember } from "@/services/api/staff.api";
import { useAuth } from "@/context/auth-context";
import { Modal } from "@/components/ui/modal";
import {
  ALL_STAFF_PERMISSION_KEYS,
  PERMISSION_DEFINITIONS,
  STAFF_PERMISSIONS,
  StaffPermission,
} from "@/lib/permissions";
import {
  Users,
  UserPlus,
  Pencil,
  KeyRound,
  Trash2,
  ShieldCheck,
  Mail,
  Phone,
  Lock,
  User,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
  Search,
  UserCheck,
  UserX,
  LayoutGrid,
  Wallet,
  Settings2,
  Check,
} from "lucide-react";

/* ------------------------------------------------------------------ */
/* Constants                                                           */
/* ------------------------------------------------------------------ */

const PERM_LABEL_MAP: Record<string, string> = Object.fromEntries(
  PERMISSION_DEFINITIONS.map((d) => [d.key, d.label])
);

const PERMISSION_GROUPS: {
  title: string;
  icon: React.ElementType;
  keys: StaffPermission[];
}[] = [
  {
    title: "Operations",
    icon: LayoutGrid,
    keys: [
      STAFF_PERMISSIONS.DASHBOARD_ACCESS,
      STAFF_PERMISSIONS.MANAGE_BOOKINGS,
      STAFF_PERMISSIONS.MANAGE_CALENDAR,
    ],
  },
  {
    title: "Finance",
    icon: Wallet,
    keys: [
      STAFF_PERMISSIONS.MANAGE_PAYMENTS,
      STAFF_PERMISSIONS.VIEW_PAYMENT_HISTORY,
      STAFF_PERMISSIONS.VIEW_REPORTS,
    ],
  },
  {
    title: "Administration",
    icon: Settings2,
    keys: [STAFF_PERMISSIONS.MANAGE_HALL_SETTINGS, STAFF_PERMISSIONS.MANAGE_STAFF],
  },
];

const PERM_DEF_MAP = Object.fromEntries(PERMISSION_DEFINITIONS.map((d) => [d.key, d]));

const inputBase =
  "w-full rounded-lg border border-[#d6cec3] bg-white py-2.5 text-sm text-[#1f2421] placeholder:text-[#a89f92] focus:border-[#1e382b] focus:ring-2 focus:ring-[#1e382b]/10 focus:outline-none transition";

type StaffFormState = {
  name: string;
  email: string;
  phone: string;
  password: string;
  isActive: boolean;
  permissions: StaffPermission[];
};

const EMPTY_CREATE_FORM: StaffFormState = {
  name: "",
  email: "",
  phone: "",
  password: "",
  isActive: true,
  permissions: [STAFF_PERMISSIONS.DASHBOARD_ACCESS],
};

/* ------------------------------------------------------------------ */
/* Small UI primitives                                                 */
/* ------------------------------------------------------------------ */

function Switch({
  checked,
  onChange,
  disabled,
  label,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  label?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
        checked ? "bg-[#1e382b]" : "bg-[#d6cec3]"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 transform rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-[18px]" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

function FieldLabel({ children, required }: { children: React.ReactNode; required?: boolean }) {
  return (
    <label className="block text-xs font-semibold text-[#1f2421] mb-1.5">
      {children}
      {required && <span className="text-rose-500 ml-0.5">*</span>}
    </label>
  );
}

function ErrorAlert({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2.5 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800">
      <AlertCircle className="h-4 w-4 mt-0.5 shrink-0 text-rose-600" />
      <span>{message}</span>
    </div>
  );
}

function IconAction({
  title,
  onClick,
  disabled,
  tone = "default",
  children,
}: {
  title: string;
  onClick: () => void;
  disabled?: boolean;
  tone?: "default" | "danger";
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex h-8 w-8 items-center justify-center rounded-lg border transition cursor-pointer disabled:opacity-35 disabled:cursor-not-allowed ${
        tone === "danger"
          ? "border-transparent text-rose-600 hover:bg-rose-50 hover:border-rose-200"
          : "border-transparent text-[#5c5449] hover:bg-[#f3eee6] hover:border-[#e5ded4] hover:text-[#1f2421]"
      }`}
    >
      {children}
    </button>
  );
}

function passwordStrength(pw: string): { score: 0 | 1 | 2 | 3; label: string } {
  if (!pw) return { score: 0, label: "" };
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw) && /[^A-Za-z0-9]/.test(pw)) score++;
  if (pw.length < 6) return { score: 1, label: "Too short" };
  const s = Math.max(1, score) as 1 | 2 | 3;
  return { score: s, label: s === 1 ? "Weak" : s === 2 ? "Good" : "Strong" };
}

/* ------------------------------------------------------------------ */
/* Permission picker (shared by create & edit)                         */
/* ------------------------------------------------------------------ */

function PermissionPicker({
  value,
  onChange,
}: {
  value: StaffPermission[];
  onChange: (next: StaffPermission[]) => void;
}) {
  const toggle = (perm: StaffPermission) =>
    onChange(value.includes(perm) ? value.filter((p) => p !== perm) : [...value, perm]);

  const toggleGroup = (keys: StaffPermission[]) => {
    const allOn = keys.every((k) => value.includes(k));
    onChange(allOn ? value.filter((p) => !keys.includes(p)) : Array.from(new Set([...value, ...keys])));
  };

  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h4 className="text-sm font-semibold text-[#1f2421]">Access Permissions</h4>
          <p className="text-xs text-[#7a6f60] mt-0.5">
            Grant only the modules this person needs.{" "}
            <span className="font-semibold text-[#1e382b]">
              {value.length} of {ALL_STAFF_PERMISSION_KEYS.length} selected
            </span>
          </p>
        </div>
        <div className="flex items-center gap-1 rounded-lg border border-[#e5ded4] bg-white p-0.5">
          <button
            type="button"
            onClick={() => onChange([...ALL_STAFF_PERMISSION_KEYS])}
            className="rounded-md px-2.5 py-1 text-xs font-semibold text-[#1e382b] hover:bg-[#eaf5ef] cursor-pointer"
          >
            Select all
          </button>
          <button
            type="button"
            onClick={() => onChange([])}
            className="rounded-md px-2.5 py-1 text-xs font-semibold text-[#7a6f60] hover:bg-[#f3eee6] cursor-pointer"
          >
            Clear
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-[#e5ded4] bg-white divide-y divide-[#efe9e0] overflow-hidden">
        {PERMISSION_GROUPS.map((group) => {
          const GroupIcon = group.icon;
          const onCount = group.keys.filter((k) => value.includes(k)).length;
          const allOn = onCount === group.keys.length;
          return (
            <div key={group.title}>
              <div className="flex items-center justify-between bg-[#faf7f2] px-4 py-2">
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[#7a6f60]">
                  <GroupIcon className="h-3.5 w-3.5" />
                  {group.title}
                  <span className="font-semibold normal-case tracking-normal text-[#a89f92]">
                    · {onCount}/{group.keys.length}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => toggleGroup(group.keys)}
                  className="text-[11px] font-semibold text-[#1e382b] hover:underline cursor-pointer"
                >
                  {allOn ? "Remove group" : "Grant group"}
                </button>
              </div>
              {group.keys.map((key) => {
                const def = PERM_DEF_MAP[key];
                if (!def) return null;
                const checked = value.includes(key);
                return (
                  <div
                    key={key}
                    onClick={() => toggle(key)}
                    className={`flex items-center justify-between gap-4 px-4 py-3 cursor-pointer transition ${
                      checked ? "bg-[#f4faf6]" : "hover:bg-[#fcfaf7]"
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[#1f2421] leading-snug">{def.label}</p>
                      <p className="text-xs text-[#7a6f60] mt-0.5 leading-snug">{def.description}</p>
                    </div>
                    <div onClick={(e) => e.stopPropagation()}>
                      <Switch checked={checked} onChange={() => toggle(key)} label={def.label} />
                    </div>
                  </div>
                );
              })}
            </div>
          );
        })}
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Main panel                                                          */
/* ------------------------------------------------------------------ */

export function StaffManagementPanel() {
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();

  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">("all");

  // Create
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState<StaffFormState>(EMPTY_CREATE_FORM);
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [editForm, setEditForm] = useState<Omit<StaffFormState, "password">>({
    name: "",
    email: "",
    phone: "",
    isActive: true,
    permissions: [],
  });
  const [editError, setEditError] = useState<string | null>(null);

  // Reset password
  const [resetTarget, setResetTarget] = useState<StaffMember | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  // Delete confirm
  const [deleteTarget, setDeleteTarget] = useState<StaffMember | null>(null);

  const { data: staffList = [], isLoading } = useQuery<StaffMember[]>({
    queryKey: ["owner-staff-members"],
    queryFn: async () => {
      const res = await staffApi.list();
      return (res as any)?.staff || [];
    },
  });

  const stats = useMemo(() => {
    const active = staffList.filter((s) => s.isActive).length;
    return { total: staffList.length, active, inactive: staffList.length - active };
  }, [staffList]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return staffList.filter((s) => {
      if (statusFilter === "active" && !s.isActive) return false;
      if (statusFilter === "inactive" && s.isActive) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.email.toLowerCase().includes(q) ||
        (s.phone || "").toLowerCase().includes(q)
      );
    });
  }, [staffList, search, statusFilter]);

  const notify = (type: "success" | "error", text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 4500);
  };

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ["owner-staff-members"] });

  const createMutation = useMutation({
    mutationFn: () =>
      staffApi.create({
        name: createForm.name.trim(),
        email: createForm.email.trim(),
        phone: createForm.phone.trim() || undefined,
        password: createForm.password,
        permissions: createForm.permissions,
        isActive: createForm.isActive,
      }),
    onSuccess: () => {
      invalidate();
      setCreateOpen(false);
      setCreateForm(EMPTY_CREATE_FORM);
      setCreateError(null);
      notify("success", "Staff account created successfully.");
    },
    onError: (err: any) => setCreateError(err?.message || "Failed to create staff account."),
  });

  const updateMutation = useMutation({
    mutationFn: () =>
      staffApi.update(editingStaff!.id, {
        name: editForm.name.trim(),
        email: editForm.email.trim(),
        phone: editForm.phone.trim() || null,
        permissions: editForm.permissions,
        isActive: editForm.isActive,
      }),
    onSuccess: () => {
      invalidate();
      setEditingStaff(null);
      setEditError(null);
      notify("success", "Staff account and permissions updated.");
    },
    onError: (err: any) => setEditError(err?.message || "Failed to update staff account."),
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      staffApi.updateStatus(id, isActive),
    onSuccess: (_res, vars) => {
      invalidate();
      notify("success", `Staff account ${vars.isActive ? "activated" : "deactivated"}.`);
    },
    onError: (err: any) => notify("error", err?.message || "Failed to update account status."),
  });

  const resetPasswordMutation = useMutation({
    mutationFn: () => staffApi.resetPassword(resetTarget!.id, newPassword),
    onSuccess: () => {
      setResetTarget(null);
      setNewPassword("");
      setConfirmNewPassword("");
      setResetError(null);
      notify("success", "Staff password reset successfully.");
    },
    onError: (err: any) => setResetError(err?.message || "Failed to reset password."),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => staffApi.remove(id),
    onSuccess: () => {
      invalidate();
      setDeleteTarget(null);
      notify("success", "Staff account removed.");
    },
    onError: (err: any) => {
      setDeleteTarget(null);
      notify("error", err?.message || "Failed to delete staff account.");
    },
  });

  const openCreate = () => {
    setCreateForm(EMPTY_CREATE_FORM);
    setCreateError(null);
    setShowCreatePassword(false);
    setCreateOpen(true);
  };

  const openEdit = (staff: StaffMember) => {
    setEditingStaff(staff);
    setEditForm({
      name: staff.name,
      email: staff.email,
      phone: staff.phone || "",
      isActive: staff.isActive,
      permissions: [...(staff.permissions || [])],
    });
    setEditError(null);
  };

  const openReset = (staff: StaffMember) => {
    setResetTarget(staff);
    setNewPassword("");
    setConfirmNewPassword("");
    setShowResetPassword(false);
    setResetError(null);
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (createForm.name.trim().length < 2) {
      setCreateError("Name must be at least 2 characters.");
      return;
    }
    if (createForm.password.length < 6) {
      setCreateError("Password must be at least 6 characters.");
      return;
    }
    createMutation.mutate();
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setEditError(null);
    if (editForm.name.trim().length < 2) {
      setEditError("Name must be at least 2 characters.");
      return;
    }
    updateMutation.mutate();
  };

  const handleResetSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setResetError(null);
    if (newPassword.length < 6) {
      setResetError("Password must be at least 6 characters.");
      return;
    }
    if (newPassword !== confirmNewPassword) {
      setResetError("Passwords do not match.");
      return;
    }
    resetPasswordMutation.mutate();
  };

  const strength = passwordStrength(createForm.password);

  return (
    <div className="space-y-5">
      {banner && (
        <div
          className={`flex items-center gap-2.5 rounded-xl px-4 py-3 text-sm font-medium border animate-fadeIn ${
            banner.type === "success"
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : "bg-rose-50 text-rose-800 border-rose-200"
          }`}
        >
          {banner.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      <div className="rounded-2xl border border-[#e5ded4] bg-white shadow-2xs overflow-hidden">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 px-6 py-5 border-b border-[#efe9e0]">
          <div>
            <h3 className="text-lg font-semibold text-[#1f2421] tracking-tight">Team Members</h3>
            <p className="text-sm text-[#7a6f60] mt-0.5">
              Invite staff and control exactly which modules each person can access.
            </p>
          </div>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1e382b] hover:bg-[#162a20] text-white px-4 py-2.5 text-sm font-semibold transition shadow-xs cursor-pointer shrink-0 active:scale-[0.98]"
          >
            <UserPlus className="h-4 w-4" />
            Add staff member
          </button>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-3 divide-x divide-[#efe9e0] border-b border-[#efe9e0]">
          {[
            { label: "Total members", value: stats.total, icon: Users, tone: "text-[#1f2421]" },
            { label: "Active", value: stats.active, icon: UserCheck, tone: "text-emerald-700" },
            { label: "Inactive", value: stats.inactive, icon: UserX, tone: "text-[#9a8f80]" },
          ].map((s) => (
            <div key={s.label} className="px-6 py-4 flex items-center gap-3">
              <div className="hidden sm:flex h-9 w-9 items-center justify-center rounded-lg bg-[#faf7f2] border border-[#efe9e0]">
                <s.icon className={`h-4 w-4 ${s.tone}`} />
              </div>
              <div>
                <p className={`text-xl font-semibold leading-none ${s.tone}`}>{s.value}</p>
                <p className="text-xs text-[#7a6f60] mt-1">{s.label}</p>
              </div>
            </div>
          ))}
        </div>

        {/* Toolbar */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 px-6 py-4 bg-[#fcfaf7] border-b border-[#efe9e0]">
          <div className="relative flex-1">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#a89f92]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search by name, email or phone"
              className={`${inputBase} pl-9 pr-3 py-2`}
            />
          </div>
          <div className="inline-flex rounded-lg border border-[#e5ded4] bg-white p-0.5 shrink-0">
            {(["all", "active", "inactive"] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setStatusFilter(f)}
                className={`rounded-md px-3 py-1.5 text-xs font-semibold capitalize transition cursor-pointer ${
                  statusFilter === f
                    ? "bg-[#1e382b] text-white"
                    : "text-[#7a6f60] hover:text-[#1f2421]"
                }`}
              >
                {f}
              </button>
            ))}
          </div>
        </div>

        {/* List */}
        {isLoading ? (
          <div className="py-16 flex justify-center">
            <div className="h-7 w-7 animate-spin rounded-full border-[3px] border-[#1e382b] border-t-transparent" />
          </div>
        ) : staffList.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <div className="h-12 w-12 rounded-full bg-[#f3eee6] flex items-center justify-center mx-auto text-[#7a6f60]">
              <Users className="h-6 w-6" />
            </div>
            <h4 className="mt-3 text-base font-semibold text-[#1f2421]">No staff members yet</h4>
            <p className="mt-1 text-sm text-[#7a6f60] max-w-md mx-auto">
              Add receptionists, accountants or managers and give each one only the access they need.
            </p>
            <button
              type="button"
              onClick={openCreate}
              className="mt-5 inline-flex items-center gap-2 rounded-lg border border-[#d6cec3] bg-white hover:bg-[#faf7f2] px-4 py-2 text-sm font-semibold text-[#1f2421] cursor-pointer"
            >
              <UserPlus className="h-4 w-4" />
              Add your first staff member
            </button>
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-12 text-center text-sm text-[#7a6f60]">
            No staff members match your filters.
          </div>
        ) : (
          <>
            {/* Column headings (desktop) */}
            <div className="hidden lg:grid grid-cols-12 gap-4 px-6 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#9a8f80] border-b border-[#efe9e0]">
              <div className="col-span-4">Member</div>
              <div className="col-span-4">Access</div>
              <div className="col-span-2">Status</div>
              <div className="col-span-2 text-right">Actions</div>
            </div>

            <ul className="divide-y divide-[#efe9e0]">
              {filtered.map((staff) => {
                const isSelf = currentUser?.id === staff.id;
                const perms = staff.permissions || [];
                const pct = Math.round((perms.length / ALL_STAFF_PERMISSION_KEYS.length) * 100);
                const initials = staff.name
                  .split(" ")
                  .filter(Boolean)
                  .slice(0, 2)
                  .map((p) => p[0]?.toUpperCase())
                  .join("");

                return (
                  <li
                    key={staff.id}
                    className="grid grid-cols-1 lg:grid-cols-12 gap-3 lg:gap-4 px-6 py-4 items-center hover:bg-[#fcfaf7] transition"
                  >
                    {/* Member */}
                    <div className="lg:col-span-4 flex items-center gap-3 min-w-0">
                      <div
                        className={`h-10 w-10 rounded-full flex items-center justify-center text-sm font-semibold shrink-0 ${
                          staff.isActive
                            ? "bg-[#1e382b] text-white"
                            : "bg-[#ebe3d7] text-[#7a6f60]"
                        }`}
                      >
                        {initials || "?"}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-semibold text-[#1f2421] truncate">{staff.name}</p>
                          {isSelf && (
                            <span className="rounded-full bg-amber-50 border border-amber-200 px-1.5 py-px text-[10px] font-semibold text-amber-800">
                              You
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#7a6f60] truncate flex items-center gap-1 mt-0.5">
                          <Mail className="h-3 w-3 shrink-0" />
                          {staff.email}
                        </p>
                        {staff.phone && (
                          <p className="text-xs text-[#7a6f60] truncate flex items-center gap-1 mt-0.5">
                            <Phone className="h-3 w-3 shrink-0" />
                            {staff.phone}
                          </p>
                        )}
                      </div>
                    </div>

                    {/* Access */}
                    <div className="lg:col-span-4 min-w-0">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 flex-1 max-w-[140px] rounded-full bg-[#efe9e0] overflow-hidden">
                          <div
                            className="h-full rounded-full bg-[#1e382b]"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-xs font-medium text-[#5c5449]">
                          {perms.length}/{ALL_STAFF_PERMISSION_KEYS.length} modules
                        </span>
                      </div>
                      {perms.length > 0 ? (
                        <div className="mt-1.5 flex flex-wrap gap-1">
                          {perms.slice(0, 2).map((perm) => (
                            <span
                              key={perm}
                              className="inline-flex max-w-[180px] truncate rounded-md bg-[#f3eee6] px-1.5 py-0.5 text-[11px] text-[#5c5449]"
                              title={PERM_LABEL_MAP[perm] || perm}
                            >
                              {PERM_LABEL_MAP[perm] || perm}
                            </span>
                          ))}
                          {perms.length > 2 && (
                            <span
                              className="inline-flex rounded-md bg-[#f3eee6] px-1.5 py-0.5 text-[11px] font-semibold text-[#5c5449]"
                              title={perms.slice(2).map((p) => PERM_LABEL_MAP[p] || p).join(", ")}
                            >
                              +{perms.length - 2} more
                            </span>
                          )}
                        </div>
                      ) : (
                        <p className="mt-1.5 text-[11px] text-amber-700">No access granted</p>
                      )}
                    </div>

                    {/* Status */}
                    <div className="lg:col-span-2 flex items-center gap-2">
                      <Switch
                        checked={staff.isActive}
                        disabled={isSelf || toggleStatusMutation.isPending}
                        onChange={(v) => toggleStatusMutation.mutate({ id: staff.id, isActive: v })}
                        label={staff.isActive ? "Deactivate account" : "Activate account"}
                      />
                      <span
                        className={`text-xs font-medium ${
                          staff.isActive ? "text-emerald-700" : "text-[#9a8f80]"
                        }`}
                      >
                        {staff.isActive ? "Active" : "Inactive"}
                      </span>
                    </div>

                    {/* Actions */}
                    <div className="lg:col-span-2 flex items-center lg:justify-end gap-0.5">
                      <IconAction
                        title={isSelf ? "You cannot edit your own account" : "Edit details & access"}
                        disabled={isSelf}
                        onClick={() => openEdit(staff)}
                      >
                        <Pencil className="h-4 w-4" />
                      </IconAction>
                      <IconAction
                        title={isSelf ? "Cannot reset your own password here" : "Reset password"}
                        disabled={isSelf}
                        onClick={() => openReset(staff)}
                      >
                        <KeyRound className="h-4 w-4" />
                      </IconAction>
                      <IconAction
                        title="Delete account"
                        tone="danger"
                        disabled={isSelf || deleteMutation.isPending}
                        onClick={() => setDeleteTarget(staff)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </IconAction>
                    </div>
                  </li>
                );
              })}
            </ul>
          </>
        )}

        {/* Footer note */}
        <div className="flex items-start gap-2.5 px-6 py-3.5 bg-[#fcfaf7] border-t border-[#efe9e0] text-xs text-[#7a6f60]">
          <ShieldCheck className="h-4 w-4 text-[#1e382b] shrink-0 mt-px" />
          <p>
            As the hall owner you always keep full access. Staff sign in from the normal login page,
            only see the modules you grant, and can never change their own permissions.
          </p>
        </div>
      </div>

      {/* ============================================================ */}
      {/* CREATE MODAL                                                  */}
      {/* ============================================================ */}
      <Modal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Add staff member"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-6">
          {createError && <ErrorAlert message={createError} />}

          <section className="space-y-4">
            <div>
              <h4 className="text-sm font-semibold text-[#1f2421]">Account details</h4>
              <p className="text-xs text-[#7a6f60] mt-0.5">
                The staff member will sign in with this email and password.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <FieldLabel required>Full name</FieldLabel>
                <div className="relative">
                  <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#a89f92]" />
                  <input
                    type="text"
                    required
                    minLength={2}
                    autoFocus
                    value={createForm.name}
                    onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                    placeholder="e.g. Bilal Ahmed"
                    className={`${inputBase} pl-9 pr-3`}
                  />
                </div>
              </div>

              <div>
                <FieldLabel required>Login email</FieldLabel>
                <div className="relative">
                  <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#a89f92]" />
                  <input
                    type="email"
                    required
                    autoComplete="off"
                    value={createForm.email}
                    onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                    placeholder="name@example.com"
                    className={`${inputBase} pl-9 pr-3`}
                  />
                </div>
              </div>

              <div>
                <FieldLabel required>Password</FieldLabel>
                <div className="relative">
                  <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#a89f92]" />
                  <input
                    type={showCreatePassword ? "text" : "password"}
                    required
                    minLength={6}
                    autoComplete="new-password"
                    value={createForm.password}
                    onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                    placeholder="At least 6 characters"
                    className={`${inputBase} pl-9 pr-10`}
                  />
                  <button
                    type="button"
                    onClick={() => setShowCreatePassword((s) => !s)}
                    aria-label={showCreatePassword ? "Hide password" : "Show password"}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#a89f92] hover:text-[#1f2421] cursor-pointer"
                  >
                    {showCreatePassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
                {createForm.password && (
                  <div className="mt-2 flex items-center gap-2">
                    <div className="flex gap-1 flex-1">
                      {[1, 2, 3].map((i) => (
                        <div
                          key={i}
                          className={`h-1 flex-1 rounded-full ${
                            strength.score >= i
                              ? strength.score === 1
                                ? "bg-rose-400"
                                : strength.score === 2
                                ? "bg-amber-400"
                                : "bg-emerald-500"
                              : "bg-[#efe9e0]"
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-[11px] font-medium text-[#7a6f60] w-16 text-right">
                      {strength.label}
                    </span>
                  </div>
                )}
              </div>

              <div>
                <FieldLabel>Phone</FieldLabel>
                <div className="relative">
                  <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#a89f92]" />
                  <input
                    type="tel"
                    value={createForm.phone}
                    onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                    placeholder="0300-0000000 (optional)"
                    className={`${inputBase} pl-9 pr-3`}
                  />
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4 rounded-xl border border-[#e5ded4] bg-white px-4 py-3">
              <div>
                <p className="text-sm font-medium text-[#1f2421]">Account active</p>
                <p className="text-xs text-[#7a6f60]">Allow this person to sign in immediately</p>
              </div>
              <Switch
                checked={createForm.isActive}
                onChange={(v) => setCreateForm({ ...createForm, isActive: v })}
                label="Account active"
              />
            </div>
          </section>

          <PermissionPicker
            value={createForm.permissions}
            onChange={(permissions) => setCreateForm({ ...createForm, permissions })}
          />

          <div className="sticky bottom-0 -mx-4 sm:-mx-6 -mb-4 sm:-mb-6 flex items-center justify-end gap-2 border-t border-[#e5ded4] bg-[#faf7f2] px-4 sm:px-6 py-4">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-[#d6cec3] bg-white px-4 py-2.5 text-sm font-semibold text-[#1f2421] hover:bg-[#f3eee6] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-5 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {createMutation.isPending ? (
                <span className="h-4 w-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
              ) : (
                <UserPlus className="h-4 w-4" />
              )}
              {createMutation.isPending ? "Creating…" : "Create account"}
            </button>
          </div>
        </form>
      </Modal>

      {/* ============================================================ */}
      {/* EDIT MODAL                                                    */}
      {/* ============================================================ */}
      <Modal
        isOpen={!!editingStaff}
        onClose={() => setEditingStaff(null)}
        title={editingStaff ? `Edit ${editingStaff.name}` : "Edit staff member"}
        maxWidth="max-w-2xl"
      >
        {editingStaff && (
          <form onSubmit={handleEditSubmit} className="space-y-6">
            {editError && <ErrorAlert message={editError} />}

            <section className="space-y-4">
              <h4 className="text-sm font-semibold text-[#1f2421]">Account details</h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <FieldLabel required>Full name</FieldLabel>
                  <div className="relative">
                    <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#a89f92]" />
                    <input
                      type="text"
                      required
                      minLength={2}
                      value={editForm.name}
                      onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                      className={`${inputBase} pl-9 pr-3`}
                    />
                  </div>
                </div>
                <div>
                  <FieldLabel required>Login email</FieldLabel>
                  <div className="relative">
                    <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#a89f92]" />
                    <input
                      type="email"
                      required
                      value={editForm.email}
                      onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                      className={`${inputBase} pl-9 pr-3`}
                    />
                  </div>
                </div>
                <div>
                  <FieldLabel>Phone</FieldLabel>
                  <div className="relative">
                    <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#a89f92]" />
                    <input
                      type="tel"
                      value={editForm.phone}
                      onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                      placeholder="Optional"
                      className={`${inputBase} pl-9 pr-3`}
                    />
                  </div>
                </div>
                <div className="flex items-end">
                  <div className="w-full flex items-center justify-between gap-4 rounded-lg border border-[#d6cec3] bg-white px-3.5 py-2.5">
                    <span className="text-sm font-medium text-[#1f2421]">Account active</span>
                    <Switch
                      checked={editForm.isActive}
                      onChange={(v) => setEditForm({ ...editForm, isActive: v })}
                      label="Account active"
                    />
                  </div>
                </div>
              </div>
            </section>

            <PermissionPicker
              value={editForm.permissions}
              onChange={(permissions) => setEditForm({ ...editForm, permissions })}
            />

            <div className="sticky bottom-0 -mx-4 sm:-mx-6 -mb-4 sm:-mb-6 flex items-center justify-end gap-2 border-t border-[#e5ded4] bg-[#faf7f2] px-4 sm:px-6 py-4">
              <button
                type="button"
                onClick={() => setEditingStaff(null)}
                className="rounded-lg border border-[#d6cec3] bg-white px-4 py-2.5 text-sm font-semibold text-[#1f2421] hover:bg-[#f3eee6] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={updateMutation.isPending}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-5 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                <Check className="h-4 w-4" />
                {updateMutation.isPending ? "Saving…" : "Save changes"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* ============================================================ */}
      {/* RESET PASSWORD MODAL                                          */}
      {/* ============================================================ */}
      <Modal
        isOpen={!!resetTarget}
        onClose={() => setResetTarget(null)}
        title="Reset password"
        maxWidth="max-w-md"
      >
        {resetTarget && (
          <form onSubmit={handleResetSubmit} className="space-y-4">
            <p className="text-sm text-[#7a6f60]">
              Set a new password for{" "}
              <strong className="font-semibold text-[#1f2421]">{resetTarget.name}</strong>. They will be
              signed out of all active sessions.
            </p>

            {resetError && <ErrorAlert message={resetError} />}

            <div>
              <FieldLabel required>New password</FieldLabel>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#a89f92]" />
                <input
                  type={showResetPassword ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="At least 6 characters"
                  className={`${inputBase} pl-9 pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowResetPassword((s) => !s)}
                  aria-label={showResetPassword ? "Hide password" : "Show password"}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[#a89f92] hover:text-[#1f2421] cursor-pointer"
                >
                  {showResetPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <FieldLabel required>Confirm password</FieldLabel>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#a89f92]" />
                <input
                  type={showResetPassword ? "text" : "password"}
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Re-enter password"
                  className={`${inputBase} pl-9 pr-3`}
                />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResetTarget(null)}
                className="rounded-lg border border-[#d6cec3] bg-white px-4 py-2.5 text-sm font-semibold text-[#1f2421] hover:bg-[#f3eee6] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resetPasswordMutation.isPending}
                className="rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-5 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                {resetPasswordMutation.isPending ? "Updating…" : "Reset password"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* ============================================================ */}
      {/* DELETE CONFIRM MODAL                                          */}
      {/* ============================================================ */}
      <Modal
        isOpen={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        maxWidth="max-w-sm"
      >
        {deleteTarget && (
          <div className="space-y-4 text-center">
            <div className="mx-auto h-12 w-12 rounded-full bg-rose-50 border border-rose-200 flex items-center justify-center">
              <Trash2 className="h-5 w-5 text-rose-600" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#1f2421]">Remove {deleteTarget.name}?</h3>
              <p className="mt-1 text-sm text-[#7a6f60]">
                {deleteTarget.email} will lose access to the portal immediately. This cannot be undone.
              </p>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="flex-1 rounded-lg border border-[#d6cec3] bg-white px-4 py-2.5 text-sm font-semibold text-[#1f2421] hover:bg-[#f3eee6] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteMutation.isPending}
                onClick={() => deleteMutation.mutate(deleteTarget.id)}
                className="flex-1 inline-flex items-center justify-center gap-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 px-4 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                <Trash2 className="h-4 w-4" />
                {deleteMutation.isPending ? "Removing…" : "Remove"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
