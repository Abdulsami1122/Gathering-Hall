"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { ownerApi, Owner } from "@/services/api/owner.api";
import {
  ownerPaymentApi,
  OwnerPayment,
  OwnerPaymentSummary,
  formatPKR,
  formatPaidOn,
} from "@/services/api/owner-payment.api";
import { Modal } from "@/components/ui/modal";
import {
  Wallet,
  Save,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Users,
  CalendarDays,
  TrendingUp,
  Receipt,
} from "lucide-react";

const inputCls =
  "w-full rounded-lg border border-[#d6cec3] bg-white py-2.5 text-sm text-[#1f2421] placeholder:text-[#a89f92] focus:border-[#1e382b] focus:ring-2 focus:ring-[#1e382b]/10 focus:outline-none transition";

export const PAYMENT_QUERY_KEYS = ["owner-payments", "owner-payments-summary"];

export function OwnerPaymentsPanel() {
  const queryClient = useQueryClient();
  const today = format(new Date(), "yyyy-MM-dd");

  const [ownerId, setOwnerId] = useState("");
  const [amount, setAmount] = useState("");
  const [paidOn, setPaidOn] = useState(today);
  const [note, setNote] = useState("");
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<OwnerPayment | null>(null);

  const notify = (type: "success" | "error", text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 4500);
  };

  const { data: owners = [] } = useQuery<Owner[]>({
    queryKey: ["owner-payment-owner-options"],
    queryFn: async () => ((await ownerApi.getAll({ limit: 100 })) as { owners: Owner[] }).owners,
  });

  const { data: summary } = useQuery<OwnerPaymentSummary>({
    queryKey: ["owner-payments-summary"],
    queryFn: async () => ((await ownerPaymentApi.summary()) as { summary: OwnerPaymentSummary }).summary,
  });

  const { data: payments = [], isLoading } = useQuery<OwnerPayment[]>({
    queryKey: ["owner-payments"],
    queryFn: async () => ((await ownerPaymentApi.list({ limit: 200 })) as { payments: OwnerPayment[] }).payments,
  });

  const refresh = () => PAYMENT_QUERY_KEYS.forEach((k) => queryClient.invalidateQueries({ queryKey: [k] }));

  const saveMutation = useMutation({
    mutationFn: () =>
      ownerPaymentApi.create({
        ownerId,
        amount: Number(amount),
        paidOn: paidOn || undefined,
        note: note.trim() || undefined,
      }),
    onSuccess: () => {
      const name = owners.find((o) => o.id === ownerId)?.name || "owner";
      refresh();
      setAmount("");
      setNote("");
      setPaidOn(today);
      notify("success", `Saved: ${formatPKR(Number(amount))} paid by ${name}.`);
    },
    onError: (err: any) => notify("error", err?.message || "Failed to save payment."),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => ownerPaymentApi.remove(id),
    onSuccess: () => {
      refresh();
      setDeleteTarget(null);
      notify("success", "Payment record deleted.");
    },
    onError: (err: any) => {
      setDeleteTarget(null);
      notify("error", err?.message || "Failed to delete payment.");
    },
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerId) return notify("error", "Please select an owner.");
    if (!(Number(amount) > 0)) return notify("error", "Enter how much the owner paid.");
    saveMutation.mutate();
  };

  const tiles = [
    { label: "Total received", value: formatPKR(summary?.totalReceived ?? 0), icon: Wallet, tone: "text-[#1e382b]", chip: "bg-[#eaf5ef]" },
    { label: "This month", value: formatPKR(summary?.thisMonth ?? 0), icon: CalendarDays, tone: "text-amber-700", chip: "bg-amber-50" },
    { label: "Owners who paid", value: String(summary?.ownersPaid ?? 0), icon: Users, tone: "text-sky-700", chip: "bg-sky-50" },
  ];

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

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Form card */}
        <form
          onSubmit={handleSubmit}
          className="lg:col-span-5 rounded-2xl border border-[#e5ded4] bg-white shadow-2xs overflow-hidden lg:sticky lg:top-2"
        >
          <div className="px-5 sm:px-6 py-4 border-b border-[#efe9e0] bg-[#fcfaf7]">
            <h3 className="text-base font-semibold text-[#1f2421]">Record owner payment</h3>
            <p className="text-xs sm:text-sm text-[#7a6f60] mt-0.5">
              Choose the owner and enter how much they paid you.
            </p>
          </div>
          <div className="p-5 sm:p-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#1f2421] mb-1.5">Owner</label>
              <select
                value={ownerId}
                onChange={(e) => setOwnerId(e.target.value)}
                required
                className={`${inputCls} px-3 cursor-pointer`}
              >
                <option value="">Select owner…</option>
                {owners.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name} — {o.email}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-semibold text-[#1f2421] mb-1.5">Amount paid (PKR)</label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-[#a89f92]">PKR</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="1"
                    step="any"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0"
                    className={`${inputCls} pl-11 pr-3`}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#1f2421] mb-1.5">Date paid</label>
                <input
                  type="date"
                  required
                  value={paidOn}
                  onChange={(e) => setPaidOn(e.target.value)}
                  className={`${inputCls} px-3`}
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#1f2421] mb-1.5">Note (optional)</label>
              <input
                type="text"
                maxLength={300}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="e.g. December fee, cash"
                className={`${inputCls} px-3`}
              />
            </div>

            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-5 py-2.5 text-sm font-semibold text-white active:scale-[0.98] transition cursor-pointer disabled:opacity-60"
            >
              <Save className="h-4 w-4" />
              {saveMutation.isPending ? "Saving…" : "Save payment"}
            </button>
          </div>
        </form>

        {/* Right column */}
        <div className="lg:col-span-7 min-w-0 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {tiles.map((t) => (
              <div key={t.label} className="rounded-2xl border border-[#e5ded4] bg-[#faf7f2] p-4 shadow-2xs min-w-0">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[11px] font-semibold text-[#7a6f60]">{t.label}</p>
                  <span className={`flex h-7 w-7 items-center justify-center rounded-lg border border-[#e5ded4] ${t.chip}`}>
                    <t.icon className={`h-3.5 w-3.5 ${t.tone}`} />
                  </span>
                </div>
                <p className={`mt-2 text-lg font-semibold leading-none truncate ${t.tone}`}>{t.value}</p>
              </div>
            ))}
          </div>

          {/* Paid by owner */}
          <section className="rounded-2xl border border-[#e5ded4] bg-white shadow-2xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#efe9e0] bg-[#fcfaf7] flex items-center gap-2">
              <TrendingUp className="h-4 w-4 text-[#1e382b]" />
              <h3 className="text-sm font-semibold text-[#1f2421]">Paid by owner</h3>
            </div>
            {!summary || summary.perOwner.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-[#7a6f60]">No payments recorded yet.</p>
            ) : (
              <ul className="divide-y divide-[#efe9e0]">
                {summary.perOwner.map((o) => (
                  <li key={o.ownerId} className="flex items-center justify-between gap-3 px-5 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#1f2421] truncate">{o.ownerName}</p>
                      <p className="text-xs text-[#7a6f60]">
                        {o.count} payment{o.count === 1 ? "" : "s"} · last {formatPaidOn(o.lastPaidOn)}
                      </p>
                    </div>
                    <p className="text-sm font-semibold text-[#1e382b] shrink-0">{formatPKR(o.total)}</p>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* History */}
          <section className="rounded-2xl border border-[#e5ded4] bg-white shadow-2xs overflow-hidden">
            <div className="px-5 py-3.5 border-b border-[#efe9e0] bg-[#fcfaf7] flex items-center gap-2">
              <Receipt className="h-4 w-4 text-[#1e382b]" />
              <h3 className="text-sm font-semibold text-[#1f2421]">Payment history</h3>
              {payments.length > 0 && (
                <span className="rounded-full bg-[#ebe3d7] px-2 py-px text-[11px] font-bold text-[#5c5449]">
                  {payments.length}
                </span>
              )}
            </div>
            {isLoading ? (
              <div className="py-10 flex justify-center">
                <div className="h-6 w-6 animate-spin rounded-full border-[3px] border-[#1e382b] border-t-transparent" />
              </div>
            ) : payments.length === 0 ? (
              <p className="px-5 py-8 text-center text-sm text-[#7a6f60]">
                Saved payments will appear here, one line per payment.
              </p>
            ) : (
              <ul className="divide-y divide-[#efe9e0]">
                {payments.map((p) => (
                  <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-3 hover:bg-[#fcfaf7]">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-[#1f2421] truncate">{p.ownerName}</p>
                      <p className="text-xs text-[#7a6f60] truncate">
                        {formatPaidOn(p.paidOn)}
                        {p.note ? ` · ${p.note}` : ""}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <p className="text-sm font-semibold text-[#1f2421]">{formatPKR(p.amount)}</p>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(p)}
                        aria-label="Delete payment record"
                        title="Delete payment record"
                        className="h-8 w-8 flex items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 transition cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      <Modal isOpen={!!deleteTarget} onClose={() => setDeleteTarget(null)} maxWidth="max-w-sm">
        {deleteTarget && (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-rose-200 bg-rose-50 text-rose-600">
              <Trash2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#1f2421]">Delete this payment record?</h3>
              <p className="mt-1 text-sm text-[#7a6f60]">
                {formatPKR(deleteTarget.amount)} from {deleteTarget.ownerName} ({formatPaidOn(deleteTarget.paidOn)}) will be removed from your totals.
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
                className="flex-1 rounded-lg bg-rose-600 hover:bg-rose-700 px-4 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
              >
                {deleteMutation.isPending ? "Deleting…" : "Delete"}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
