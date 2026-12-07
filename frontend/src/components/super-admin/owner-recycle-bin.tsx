"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ownerApi, DeletedOwner } from "@/services/api/owner.api";
import { Modal } from "@/components/ui/modal";
import {
  Trash2,
  RotateCcw,
  Mail,
  Phone,
  Building2,
  CalendarCheck,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
} from "lucide-react";

function timeAgo(iso: string): string {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  const hr = Math.floor(min / 60);
  if (hr < 24) return `${hr} hr ago`;
  const day = Math.floor(hr / 24);
  if (day < 30) return `${day} day${day === 1 ? "" : "s"} ago`;
  return new Date(iso).toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" });
}

export function OwnerRecycleBin() {
  const queryClient = useQueryClient();
  const [purgeTarget, setPurgeTarget] = useState<DeletedOwner | null>(null);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const notify = (type: "success" | "error", text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 4500);
  };

  const { data, isLoading } = useQuery({
    queryKey: ["owner-recycle-bin"],
    queryFn: async () => ((await ownerApi.getRecycleBin()) as { owners: DeletedOwner[] }).owners,
  });
  const owners = data ?? [];

  const refresh = () =>
    ["owner-recycle-bin", "admin-owners", "admin-recent-owners", "super-admin-overview", "owner-access-summary", "owner-access-list"].forEach(
      (key) => queryClient.invalidateQueries({ queryKey: [key] })
    );

  const restoreMutation = useMutation({
    mutationFn: (id: string) => ownerApi.restore(id),
    onSuccess: () => {
      refresh();
      notify("success", "Owner restored. They are back in the Hall Owners list.");
    },
    onError: (err: any) => notify("error", err?.message || "Failed to restore owner."),
  });

  const purgeMutation = useMutation({
    mutationFn: (id: string) => ownerApi.purge(id),
    onSuccess: () => {
      refresh();
      setPurgeTarget(null);
      notify("success", "Owner and all of their data were permanently deleted.");
    },
    onError: (err: any) => {
      setPurgeTarget(null);
      notify("error", err?.message || "Failed to delete owner permanently.");
    },
  });

  return (
    <div className="space-y-4">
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

      <section className="rounded-2xl border border-[#e5ded4] bg-white shadow-2xs overflow-hidden">
        <div className="px-5 sm:px-6 py-4 border-b border-[#efe9e0] bg-[#fcfaf7]">
          <div className="flex items-center gap-2">
            <h3 className="text-base font-semibold text-[#1f2421]">Recycle Bin</h3>
            {owners.length > 0 && (
              <span className="rounded-full bg-rose-100 border border-rose-200 px-2 py-px text-[11px] font-bold text-rose-700">
                {owners.length}
              </span>
            )}
          </div>
          <p className="text-xs sm:text-sm text-[#7a6f60] mt-0.5">
            Deleted owners are kept here with all their data. They can't sign in until you restore them.
          </p>
        </div>

        {isLoading ? (
          <div className="py-14 flex justify-center">
            <div className="h-7 w-7 animate-spin rounded-full border-[3px] border-[#1e382b] border-t-transparent" />
          </div>
        ) : owners.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#f3eee6] text-[#7a6f60]">
              <Trash2 className="h-6 w-6" />
            </div>
            <h4 className="mt-3 text-base font-semibold text-[#1f2421]">Recycle Bin is empty</h4>
            <p className="mt-1 text-sm text-[#7a6f60]">Owners you delete from Hall Owners will show up here.</p>
          </div>
        ) : (
          <ul className="divide-y divide-[#efe9e0]">
            {owners.map((o) => (
              <li key={o.id} className="flex flex-col lg:flex-row lg:items-center gap-3 lg:gap-5 px-5 sm:px-6 py-4">
                <div className="flex items-center gap-3 min-w-0 lg:flex-1">
                  <div className="h-10 w-10 shrink-0 rounded-full bg-[#ebe3d7] text-[#5c5449] flex items-center justify-center text-sm font-semibold uppercase">
                    {o.name?.charAt(0) || "?"}
                  </div>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#1f2421] truncate">{o.name}</p>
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
                  </div>
                </div>

                <div className="flex items-center gap-4 text-xs text-[#5c5449] lg:w-56">
                  <span className="inline-flex items-center gap-1" title="Halls">
                    <Building2 className="h-3.5 w-3.5" />
                    {o.hallsCount} hall{o.hallsCount === 1 ? "" : "s"}
                  </span>
                  <span className="inline-flex items-center gap-1" title="Bookings">
                    <CalendarCheck className="h-3.5 w-3.5" />
                    {o.bookingsCount} booking{o.bookingsCount === 1 ? "" : "s"}
                  </span>
                </div>

                <p className="text-xs text-[#9a8f80] lg:w-28" title={new Date(o.deletedAt).toLocaleString()}>
                  Deleted {timeAgo(o.deletedAt)}
                </p>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={restoreMutation.isPending}
                    onClick={() => restoreMutation.mutate(o.id)}
                    className="flex-1 lg:flex-none inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 px-3.5 py-2 text-xs font-semibold text-white cursor-pointer active:scale-[0.98] disabled:opacity-60"
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    Restore
                  </button>
                  <button
                    type="button"
                    onClick={() => setPurgeTarget(o)}
                    className="flex-1 lg:flex-none inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-300 bg-white hover:bg-rose-50 px-3.5 py-2 text-xs font-semibold text-rose-700 cursor-pointer active:scale-[0.98]"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Delete forever
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <Modal isOpen={!!purgeTarget} onClose={() => setPurgeTarget(null)} maxWidth="max-w-sm">
        {purgeTarget && (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-rose-200 bg-rose-50 text-rose-600">
              <AlertTriangle className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#1f2421]">Delete {purgeTarget.name} forever?</h3>
              <p className="mt-1 text-sm text-[#7a6f60]">
                This permanently erases the owner, their {purgeTarget.hallsCount} hall
                {purgeTarget.hallsCount === 1 ? "" : "s"}, {purgeTarget.bookingsCount} booking
                {purgeTarget.bookingsCount === 1 ? "" : "s"}, customers and staff. This cannot be undone.
              </p>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setPurgeTarget(null)}
                className="flex-1 rounded-lg border border-[#d6cec3] bg-white px-4 py-2.5 text-sm font-semibold text-[#1f2421] hover:bg-[#f3eee6] cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={purgeMutation.isPending}
                onClick={() => purgeMutation.mutate(purgeTarget.id)}
                className="flex-1 rounded-lg bg-rose-600 hover:bg-rose-700 px-4 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                {purgeMutation.isPending ? "Deleting…" : "Delete forever"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
