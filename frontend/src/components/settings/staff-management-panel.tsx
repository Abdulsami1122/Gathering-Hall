"use client";

import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { staffApi, StaffMember } from "@/services/api/staff.api";
import { useAuth } from "@/context/auth-context";
import { Modal } from "@/components/ui/modal";
import {
  ALL_STAFF_PERMISSION_KEYS,
  PERMISSION_DEFINITIONS,
  StaffPermission,
} from "@/lib/permissions";
import {
  Users,
  Plus,
  Edit3,
  KeyRound,
  Trash2,
  Power,
  ShieldCheck,
  Mail,
  Phone,
  Lock,
  User,
  Eye,
  EyeOff,
  CheckCircle2,
  AlertCircle,
} from "lucide-react";

const PERM_LABEL_MAP: Record<string, string> = Object.fromEntries(
  PERMISSION_DEFINITIONS.map((d) => [d.key, d.label])
);

export function StaffManagementPanel() {
  const { user: currentUser } = useAuth();
  const queryClient = useQueryClient();

  const [bannerMessage, setBannerMessage] = useState<{ type: "success" | "error"; text: string } | null>(
    null
  );

  // Create Staff Modal State
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    isActive: true,
    permissions: ["DASHBOARD_ACCESS"] as StaffPermission[],
  });
  const [showCreatePassword, setShowCreatePassword] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  // Edit Staff Modal State
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [editForm, setEditForm] = useState({
    name: "",
    email: "",
    phone: "",
    isActive: true,
    permissions: [] as StaffPermission[],
  });
  const [editError, setEditError] = useState<string | null>(null);

  // Reset Password Modal State
  const [resetStaffTarget, setResetStaffTarget] = useState<StaffMember | null>(null);
  const [newPassword, setNewPassword] = useState("");
  const [confirmNewPassword, setConfirmNewPassword] = useState("");
  const [showResetPassword, setShowResetPassword] = useState(false);
  const [resetError, setResetError] = useState<string | null>(null);

  const { data: staffList = [], isLoading } = useQuery<StaffMember[]>({
    queryKey: ["owner-staff-members"],
    queryFn: async () => {
      const res = await staffApi.list();
      return (res as any)?.staff || [];
    },
  });

  const notify = (type: "success" | "error", text: string) => {
    setBannerMessage({ type, text });
    setTimeout(() => setBannerMessage(null), 4500);
  };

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
      queryClient.invalidateQueries({ queryKey: ["owner-staff-members"] });
      setCreateOpen(false);
      setCreateForm({
        name: "",
        email: "",
        phone: "",
        password: "",
        isActive: true,
        permissions: ["DASHBOARD_ACCESS"],
      });
      setCreateError(null);
      notify("success", "Staff account created successfully.");
    },
    onError: (err: any) => {
      setCreateError(err?.message || "Failed to create staff account.");
    },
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
      queryClient.invalidateQueries({ queryKey: ["owner-staff-members"] });
      setEditingStaff(null);
      setEditError(null);
      notify("success", "Staff account and permissions updated.");
    },
    onError: (err: any) => {
      setEditError(err?.message || "Failed to update staff account.");
    },
  });

  const toggleStatusMutation = useMutation({
    mutationFn: ({ id, isActive }: { id: string; isActive: boolean }) =>
      staffApi.updateStatus(id, isActive),
    onSuccess: (_res, vars) => {
      queryClient.invalidateQueries({ queryKey: ["owner-staff-members"] });
      notify(
        "success",
        `Staff account ${vars.isActive ? "activated" : "deactivated"} successfully.`
      );
    },
    onError: (err: any) => {
      notify("error", err?.message || "Failed to update account status.");
    },
  });

  const resetPasswordMutation = useMutation({
    mutationFn: () => staffApi.resetPassword(resetStaffTarget!.id, newPassword),
    onSuccess: () => {
      setResetStaffTarget(null);
      setNewPassword("");
      setConfirmNewPassword("");
      setResetError(null);
      notify("success", "Staff password reset successfully.");
    },
    onError: (err: any) => {
      setResetError(err?.message || "Failed to reset password.");
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => staffApi.remove(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["owner-staff-members"] });
      notify("success", "Staff account removed permanently.");
    },
    onError: (err: any) => {
      notify("error", err?.message || "Failed to delete staff account.");
    },
  });

  const openEditModal = (staff: StaffMember) => {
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

  const openResetModal = (staff: StaffMember) => {
    setResetStaffTarget(staff);
    setNewPassword("");
    setConfirmNewPassword("");
    setShowResetPassword(false);
    setResetError(null);
  };

  const toggleCreatePerm = (perm: StaffPermission) => {
    setCreateForm((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(perm)
        ? prev.permissions.filter((p) => p !== perm)
        : [...prev.permissions, perm],
    }));
  };

  const toggleEditPerm = (perm: StaffPermission) => {
    setEditForm((prev) => ({
      ...prev,
      permissions: prev.permissions.includes(perm)
        ? prev.permissions.filter((p) => p !== perm)
        : [...prev.permissions, perm],
    }));
  };

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setCreateError(null);
    if (createForm.password.length < 6) {
      setCreateError("Password must be at least 6 characters.");
      return;
    }
    createMutation.mutate();
  };

  const handleEditSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setEditError(null);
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

  return (
    <div className="space-y-6">
      {bannerMessage && (
        <div
          className={`flex items-center gap-2 rounded-xl p-4 text-xs font-semibold border animate-fadeIn ${
            bannerMessage.type === "success"
              ? "bg-emerald-50 text-emerald-800 border-emerald-200"
              : "bg-rose-50 text-rose-800 border-rose-200"
          }`}
        >
          {bannerMessage.type === "success" ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 text-rose-600 shrink-0" />
          )}
          <span>{bannerMessage.text}</span>
        </div>
      )}

      <div className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-6 sm:p-7 space-y-6 shadow-2xs">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-[#e5ded4]">
          <div>
            <div className="flex items-center gap-2">
              <h3 className="font-serif text-xl text-[#1f2421] font-normal leading-tight">
                Staff Management & Permissions
              </h3>
              <span className="px-2 py-0.5 rounded-full text-xs font-bold bg-[#eaf5ef] text-[#1e382b] border border-[#cce5d6]">
                {staffList.length} {staffList.length === 1 ? "member" : "members"}
              </span>
            </div>
            <p className="text-xs text-[#7a6f60] font-normal mt-1">
              Create staff accounts with customizable module access. Staff log in from the standard login page and only see features you enable.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              setCreateError(null);
              setCreateOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e382b] hover:bg-[#162a20] text-white px-4 py-2 text-xs font-semibold transition shadow-xs cursor-pointer shrink-0 active:scale-[0.98]"
          >
            <Plus className="h-4 w-4" />
            <span>Add Staff User</span>
          </button>
        </div>

        {/* Owner Full Control Note */}
        <div className="rounded-xl bg-white border border-[#e5ded4] px-4 py-3 flex items-start gap-2.5 text-xs">
          <ShieldCheck className="h-4 w-4 text-[#1e382b] shrink-0 mt-0.5" />
          <p className="text-[#7a6f60] leading-relaxed">
            <strong className="text-[#1f2421]">Security Notice:</strong> As the Hall Owner, you always retain full unrestricted access. Staff users can never edit their own permissions, elevate to Owner access, or view restricted routes directly.
          </p>
        </div>

        {/* Staff List */}
        {isLoading ? (
          <div className="py-12 flex justify-center">
            <div className="h-8 w-8 animate-spin rounded-full border-4 border-[#1e382b] border-t-transparent" />
          </div>
        ) : staffList.length > 0 ? (
          <div className="space-y-3">
            {staffList.map((staff) => {
              const isSelf = currentUser?.id === staff.id;
              return (
                <div
                  key={staff.id}
                  className="rounded-xl border border-[#e5ded4] bg-white p-4 sm:p-5 transition hover:border-[#d6cec3] space-y-3"
                >
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="h-10 w-10 rounded-xl bg-[#1e382b] text-white flex items-center justify-center font-bold text-sm shrink-0">
                        {staff.name.charAt(0).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <h4 className="font-bold text-sm text-[#1f2421] truncate">{staff.name}</h4>
                          <span
                            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold border ${
                              staff.isActive
                                ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                                : "bg-rose-50 text-rose-700 border-rose-200"
                            }`}
                          >
                            <span
                              className={`h-1.5 w-1.5 rounded-full ${
                                staff.isActive ? "bg-emerald-500" : "bg-rose-500"
                              }`}
                            />
                            {staff.isActive ? "Active" : "Inactive"}
                          </span>
                          {isSelf && (
                            <span className="rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                              Current Session (Protected)
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-3 text-xs text-[#7a6f60] mt-1">
                          <span className="inline-flex items-center gap-1 font-mono">
                            <Mail className="h-3 w-3" /> {staff.email}
                          </span>
                          {staff.phone && (
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Phone className="h-3 w-3" /> {staff.phone}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => openEditModal(staff)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#d6cec3] bg-white hover:bg-[#faf7f2] px-2.5 py-1.5 text-xs font-semibold text-[#1f2421] transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        title={isSelf ? "You cannot edit your own account" : "Edit details & permissions"}
                      >
                        <Edit3 className="h-3.5 w-3.5 text-[#1e382b]" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        disabled={isSelf}
                        onClick={() => openResetModal(staff)}
                        className="inline-flex items-center gap-1 rounded-lg border border-[#d6cec3] bg-white hover:bg-[#faf7f2] px-2.5 py-1.5 text-xs font-semibold text-[#1f2421] transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                        title={isSelf ? "Cannot reset your own password here" : "Reset password"}
                      >
                        <KeyRound className="h-3.5 w-3.5 text-amber-700" />
                        <span>Password</span>
                      </button>
                      <button
                        type="button"
                        disabled={isSelf || toggleStatusMutation.isPending}
                        onClick={() =>
                          toggleStatusMutation.mutate({ id: staff.id, isActive: !staff.isActive })
                        }
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed ${
                          staff.isActive
                            ? "border-amber-200 bg-amber-50/70 hover:bg-amber-100 text-amber-800"
                            : "border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-emerald-800"
                        }`}
                      >
                        <Power className="h-3.5 w-3.5" />
                        <span>{staff.isActive ? "Deactivate" : "Activate"}</span>
                      </button>
                      <button
                        type="button"
                        disabled={isSelf || deleteMutation.isPending}
                        onClick={() => {
                          if (
                            confirm(
                              `Remove staff account "${staff.name}" (${staff.email}) permanently?\n\nThey will immediately lose access to the portal.`
                            )
                          ) {
                            deleteMutation.mutate(staff.id);
                          }
                        }}
                        className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-white hover:bg-rose-50 px-2.5 py-1.5 text-xs font-semibold text-rose-700 transition cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Delete</span>
                      </button>
                    </div>
                  </div>

                  {/* Assigned Permissions Chips */}
                  <div className="pt-2.5 border-t border-[#f0eae1]">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[#7a6f60] mb-1.5">
                      Assigned Permissions ({staff.permissions?.length || 0} of {ALL_STAFF_PERMISSION_KEYS.length})
                    </p>
                    {staff.permissions && staff.permissions.length > 0 ? (
                      <div className="flex flex-wrap gap-1.5">
                        {staff.permissions.map((perm) => (
                          <span
                            key={perm}
                            className="inline-flex items-center rounded-md bg-[#faf7f2] border border-[#e5ded4] px-2 py-0.5 text-[11px] font-medium text-[#1f2421]"
                          >
                            {PERM_LABEL_MAP[perm] || perm}
                          </span>
                        ))}
                      </div>
                    ) : (
                      <span className="text-xs italic text-[#7a6f60]">
                        No permissions assigned — user cannot access any module until permissions are granted.
                      </span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-[#d6cec3] bg-white/70 p-8 text-center space-y-2">
            <div className="h-12 w-12 rounded-full bg-[#f0eae1] flex items-center justify-center mx-auto text-[#7a6f60]">
              <Users className="h-6 w-6" />
            </div>
            <h4 className="font-serif text-base text-[#1f2421] font-bold">No Staff Accounts Created</h4>
            <p className="text-xs text-[#7a6f60] max-w-md mx-auto">
              Add staff accounts for receptionists, accountants, or managers and assign only the permissions each person needs.
            </p>
          </div>
        )}
      </div>

      {/* ============================================================== */}
      {/* CREATE STAFF MODAL                                             */}
      {/* ============================================================== */}
      <Modal
        isOpen={createOpen}
        onClose={() => setCreateOpen(false)}
        title="Create New Staff Account"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleCreateSubmit} className="space-y-4 text-xs">
          {createError && (
            <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-rose-800 font-semibold">
              {createError}
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label className="block font-bold text-[#1f2421] mb-1">
                Full Name <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <User className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7a7368]" />
                <input
                  type="text"
                  required
                  value={createForm.name}
                  onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                  placeholder="e.g. Bilal Receptionist"
                  className="w-full rounded-lg border border-[#d6cec3] bg-white pl-9 pr-3 py-2 text-[#1f2421] font-medium focus:border-[#1e382b] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-[#1f2421] mb-1">
                Login Email <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7a7368]" />
                <input
                  type="email"
                  required
                  value={createForm.email}
                  onChange={(e) => setCreateForm({ ...createForm, email: e.target.value })}
                  placeholder="staff@chamkani.com"
                  className="w-full rounded-lg border border-[#d6cec3] bg-white pl-9 pr-3 py-2 text-[#1f2421] font-medium focus:border-[#1e382b] focus:outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block font-bold text-[#1f2421] mb-1">
                Password <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Lock className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7a7368]" />
                <input
                  type={showCreatePassword ? "text" : "password"}
                  required
                  minLength={6}
                  value={createForm.password}
                  onChange={(e) => setCreateForm({ ...createForm, password: e.target.value })}
                  placeholder="Minimum 6 characters"
                  className="w-full rounded-lg border border-[#d6cec3] bg-white pl-9 pr-9 py-2 text-[#1f2421] font-medium focus:border-[#1e382b] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowCreatePassword((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7a7368] hover:text-[#1f2421] cursor-pointer"
                >
                  {showCreatePassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block font-bold text-[#1f2421] mb-1">Phone (Optional)</label>
              <div className="relative">
                <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#7a7368]" />
                <input
                  type="tel"
                  value={createForm.phone}
                  onChange={(e) => setCreateForm({ ...createForm, phone: e.target.value })}
                  placeholder="0300-0000000"
                  className="w-full rounded-lg border border-[#d6cec3] bg-white pl-9 pr-3 py-2 text-[#1f2421] font-medium focus:border-[#1e382b] focus:outline-none"
                />
              </div>
            </div>
          </div>

          <label className="flex items-center gap-2 rounded-xl border border-[#e5ded4] bg-white px-3.5 py-2.5 cursor-pointer">
            <input
              type="checkbox"
              checked={createForm.isActive}
              onChange={(e) => setCreateForm({ ...createForm, isActive: e.target.checked })}
              className="h-4 w-4 rounded accent-[#1e382b]"
            />
            <span className="font-semibold text-[#1f2421]">Account Active (can log in immediately)</span>
          </label>

          {/* Permission Checkboxes */}
          <div className="rounded-xl border border-[#e5ded4] bg-white p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h4 className="font-bold text-[#1f2421]">Assign Permissions</h4>
                <p className="text-[11px] text-[#7a6f60]">
                  Select only the modules and actions this staff member is allowed to access
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setCreateForm({ ...createForm, permissions: [...ALL_STAFF_PERMISSION_KEYS] })
                  }
                  className="text-[11px] font-bold text-[#1e382b] hover:underline cursor-pointer"
                >
                  Select All
                </button>
                <span className="text-[#d6cec3]">|</span>
                <button
                  type="button"
                  onClick={() => setCreateForm({ ...createForm, permissions: [] })}
                  className="text-[11px] font-bold text-[#7a6f60] hover:text-[#1f2421] hover:underline cursor-pointer"
                >
                  Clear All
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {PERMISSION_DEFINITIONS.map((perm) => {
                const checked = createForm.permissions.includes(perm.key);
                return (
                  <label
                    key={perm.key}
                    className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition ${
                      checked
                        ? "border-[#1e382b] bg-[#eaf5ef]/50"
                        : "border-[#e5ded4] bg-[#faf7f2]/50 hover:bg-[#faf7f2]"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleCreatePerm(perm.key)}
                      className="mt-0.5 h-4 w-4 rounded accent-[#1e382b] shrink-0"
                    />
                    <div className="min-w-0">
                      <span className="block font-bold text-[#1f2421] leading-snug">{perm.label}</span>
                      <span className="block text-[10px] text-[#7a6f60] mt-0.5 leading-snug">
                        {perm.description}
                      </span>
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={() => setCreateOpen(false)}
              className="rounded-lg border border-[#d6cec3] bg-white px-4 py-2 font-semibold text-[#1f2421] hover:bg-[#faf7f2] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={createMutation.isPending}
              className="rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-5 py-2 font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {createMutation.isPending ? "Creating..." : "Create Staff Account"}
            </button>
          </div>
        </form>
      </Modal>

      {/* ============================================================== */}
      {/* EDIT STAFF DETAILS & PERMISSIONS MODAL                         */}
      {/* ============================================================== */}
      <Modal
        isOpen={!!editingStaff}
        onClose={() => setEditingStaff(null)}
        title={editingStaff ? `Edit Staff: ${editingStaff.name}` : "Edit Staff"}
        maxWidth="max-w-2xl"
      >
        {editingStaff && (
          <form onSubmit={handleEditSubmit} className="space-y-4 text-xs">
            {editError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-rose-800 font-semibold">
                {editError}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block font-bold text-[#1f2421] mb-1">Full Name</label>
                <input
                  type="text"
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="w-full rounded-lg border border-[#d6cec3] bg-white px-3 py-2 text-[#1f2421] font-medium focus:border-[#1e382b] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-[#1f2421] mb-1">Login Email</label>
                <input
                  type="email"
                  required
                  value={editForm.email}
                  onChange={(e) => setEditForm({ ...editForm, email: e.target.value })}
                  className="w-full rounded-lg border border-[#d6cec3] bg-white px-3 py-2 text-[#1f2421] font-medium focus:border-[#1e382b] focus:outline-none"
                />
              </div>

              <div>
                <label className="block font-bold text-[#1f2421] mb-1">Phone</label>
                <input
                  type="tel"
                  value={editForm.phone}
                  onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                  placeholder="Optional phone"
                  className="w-full rounded-lg border border-[#d6cec3] bg-white px-3 py-2 text-[#1f2421] font-medium focus:border-[#1e382b] focus:outline-none"
                />
              </div>

              <div className="flex items-end">
                <label className="w-full flex items-center gap-2 rounded-lg border border-[#d6cec3] bg-white px-3 py-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editForm.isActive}
                    onChange={(e) => setEditForm({ ...editForm, isActive: e.target.checked })}
                    className="h-4 w-4 rounded accent-[#1e382b]"
                  />
                  <span className="font-semibold text-[#1f2421]">Account Active</span>
                </label>
              </div>
            </div>

            <div className="rounded-xl border border-[#e5ded4] bg-white p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-bold text-[#1f2421]">Permissions</h4>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      setEditForm({ ...editForm, permissions: [...ALL_STAFF_PERMISSION_KEYS] })
                    }
                    className="text-[11px] font-bold text-[#1e382b] hover:underline cursor-pointer"
                  >
                    Select All
                  </button>
                  <span className="text-[#d6cec3]">|</span>
                  <button
                    type="button"
                    onClick={() => setEditForm({ ...editForm, permissions: [] })}
                    className="text-[11px] font-bold text-[#7a6f60] hover:text-[#1f2421] hover:underline cursor-pointer"
                  >
                    Clear All
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {PERMISSION_DEFINITIONS.map((perm) => {
                  const checked = editForm.permissions.includes(perm.key);
                  return (
                    <label
                      key={perm.key}
                      className={`flex items-start gap-2.5 rounded-xl border p-3 cursor-pointer transition ${
                        checked
                          ? "border-[#1e382b] bg-[#eaf5ef]/50"
                          : "border-[#e5ded4] bg-[#faf7f2]/50 hover:bg-[#faf7f2]"
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => toggleEditPerm(perm.key)}
                        className="mt-0.5 h-4 w-4 rounded accent-[#1e382b] shrink-0"
                      />
                      <div className="min-w-0">
                        <span className="block font-bold text-[#1f2421] leading-snug">{perm.label}</span>
                        <span className="block text-[10px] text-[#7a6f60] mt-0.5 leading-snug">
                          {perm.description}
                        </span>
                      </div>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingStaff(null)}
                className="rounded-lg border border-[#d6cec3] bg-white px-4 py-2 font-semibold text-[#1f2421] hover:bg-[#faf7f2] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={updateMutation.isPending}
                className="rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-5 py-2 font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                {updateMutation.isPending ? "Saving..." : "Save Changes"}
              </button>
            </div>
          </form>
        )}
      </Modal>

      {/* ============================================================== */}
      {/* RESET STAFF PASSWORD MODAL                                     */}
      {/* ============================================================== */}
      <Modal
        isOpen={!!resetStaffTarget}
        onClose={() => setResetStaffTarget(null)}
        title="Reset Staff Password"
        maxWidth="max-w-md"
      >
        {resetStaffTarget && (
          <form onSubmit={handleResetSubmit} className="space-y-4 text-xs">
            <p className="text-[#7a6f60]">
              Set a new login password for <strong className="text-[#1f2421]">{resetStaffTarget.name}</strong> ({resetStaffTarget.email}).
            </p>

            {resetError && (
              <div className="rounded-xl bg-rose-50 border border-rose-200 p-3 text-rose-800 font-semibold">
                {resetError}
              </div>
            )}

            <div>
              <label className="block font-bold text-[#1f2421] mb-1">New Password</label>
              <div className="relative">
                <input
                  type={showResetPassword ? "text" : "password"}
                  required
                  minLength={6}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full rounded-lg border border-[#d6cec3] bg-white pl-3 pr-9 py-2 text-[#1f2421] font-medium focus:border-[#1e382b] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => setShowResetPassword((s) => !s)}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#7a7368] hover:text-[#1f2421] cursor-pointer"
                >
                  {showResetPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            <div>
              <label className="block font-bold text-[#1f2421] mb-1">Confirm New Password</label>
              <input
                type={showResetPassword ? "text" : "password"}
                required
                minLength={6}
                value={confirmNewPassword}
                onChange={(e) => setConfirmNewPassword(e.target.value)}
                placeholder="Re-enter password"
                className="w-full rounded-lg border border-[#d6cec3] bg-white px-3 py-2 text-[#1f2421] font-medium focus:border-[#1e382b] focus:outline-none"
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setResetStaffTarget(null)}
                className="rounded-lg border border-[#d6cec3] bg-white px-4 py-2 font-semibold text-[#1f2421] hover:bg-[#faf7f2] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={resetPasswordMutation.isPending}
                className="rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-5 py-2 font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                {resetPasswordMutation.isPending ? "Updating..." : "Reset Password"}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
