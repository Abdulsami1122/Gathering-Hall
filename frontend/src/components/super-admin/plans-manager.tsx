"use client";

import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BillingCycle,
  CYCLE_LABEL,
  CYCLE_SUFFIX,
  Plan,
  PlanInput,
  formatPlanPrice,
  planApi,
} from "@/services/api/plan.api";
import { PlanCards } from "@/components/plans/plan-cards";
import { Modal } from "@/components/ui/modal";
import {
  Plus,
  Pencil,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Eye,
  Star,
  Layers,
} from "lucide-react";

const inputCls =
  "w-full rounded-lg border border-[#d6cec3] bg-white py-2.5 px-3 text-sm text-[#1f2421] placeholder:text-[#a89f92] focus:border-[#1e382b] focus:ring-2 focus:ring-[#1e382b]/10 focus:outline-none transition";

type FormState = {
  name: string;
  billingCycle: BillingCycle;
  price: string;
  description: string;
  features: string; // one per line
  isActive: boolean;
  isPopular: boolean;
  sortOrder: string;
  tagline: string;
  whatsappNumber: string;
  isCustomPrice: boolean;
  showTrial: boolean;
};

const EMPTY: FormState = {
  name: "",
  billingCycle: "MONTHLY",
  price: "",
  description: "",
  features: "",
  isActive: true,
  isPopular: false,
  sortOrder: "0",
  tagline: "",
  whatsappNumber: "",
  isCustomPrice: false,
  showTrial: true,
};

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors cursor-pointer ${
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

/** Super Admin: create, edit, hide and delete the plans shown on the sign-in page. */
export function PlansManager() {
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Plan | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<FormState>(EMPTY);
  const [formError, setFormError] = useState<string | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Plan | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [banner, setBanner] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const notify = (type: "success" | "error", text: string) => {
    setBanner({ type, text });
    setTimeout(() => setBanner(null), 4500);
  };

  const { data: plans = [], isLoading } = useQuery<Plan[]>({
    queryKey: ["admin-plans"],
    queryFn: async () => ((await planApi.listAll()) as { plans: Plan[] }).plans,
  });

  const refresh = () => {
    queryClient.invalidateQueries({ queryKey: ["admin-plans"] });
    queryClient.invalidateQueries({ queryKey: ["public-plans"] });
  };

  const toPayload = (): PlanInput => ({
    name: form.name.trim(),
    billingCycle: form.billingCycle,
    price: form.isCustomPrice ? 0 : Number(form.price),
    description: form.description.trim() || null,
    features: form.features.split("\n").map((f) => f.trim()).filter(Boolean),
    isActive: form.isActive,
    isPopular: form.isPopular,
    sortOrder: Number(form.sortOrder) || 0,
    tagline: form.tagline.trim() || null,
    whatsappNumber: form.whatsappNumber.trim(),
    isCustomPrice: form.isCustomPrice,
    showTrial: form.showTrial,
  });

  const saveMutation = useMutation({
    mutationFn: () => (editing ? planApi.update(editing.id, toPayload()) : planApi.create(toPayload())),
    onSuccess: () => {
      refresh();
      notify("success", editing ? "Plan updated." : "Plan created. It now shows on the sign-in page.");
      setFormOpen(false);
      setEditing(null);
    },
    onError: (err: any) => setFormError(err?.message || "Failed to save plan."),
  });

  const toggleMutation = useMutation({
    mutationFn: (p: Plan) => planApi.update(p.id, { isActive: !p.isActive }),
    onSuccess: (_r, p) => {
      refresh();
      notify("success", p.isActive ? `"${p.name}" is now hidden from the sign-in page.` : `"${p.name}" is now visible.`);
    },
    onError: (err: any) => notify("error", err?.message || "Failed to update plan."),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => planApi.remove(id),
    onSuccess: () => {
      refresh();
      setDeleteTarget(null);
      notify("success", "Plan deleted.");
    },
    onError: (err: any) => {
      setDeleteTarget(null);
      notify("error", err?.message || "Failed to delete plan.");
    },
  });

  const openCreate = () => {
    setEditing(null);
    setForm(EMPTY);
    setFormError(null);
    setFormOpen(true);
  };

  const openEdit = (p: Plan) => {
    setEditing(p);
    setForm({
      name: p.name,
      billingCycle: p.billingCycle,
      price: String(p.price),
      description: p.description || "",
      features: p.features.join("\n"),
      isActive: p.isActive,
      isPopular: p.isPopular,
      sortOrder: String(p.sortOrder),
      tagline: p.tagline || "",
      whatsappNumber: p.whatsappNumber || "",
      isCustomPrice: p.isCustomPrice,
      showTrial: p.showTrial,
    });
    setFormError(null);
    setFormOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (form.name.trim().length < 2) return setFormError("Plan name must be at least 2 characters.");
    if (!form.isCustomPrice && (form.price === "" || Number(form.price) < 0)) return setFormError("Enter a valid price.");
    saveMutation.mutate();
  };

  const grouped: { cycle: BillingCycle; items: Plan[] }[] = (["MONTHLY", "YEARLY", "ONE_TIME"] as BillingCycle[])
    .map((cycle) => ({ cycle, items: plans.filter((p) => p.billingCycle === cycle) }))
    .filter((g) => g.items.length > 0);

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
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-5 sm:px-6 py-4 border-b border-[#efe9e0] bg-[#fcfaf7]">
          <div>
            <h3 className="text-base font-semibold text-[#1f2421]">Subscription plans</h3>
            <p className="text-xs sm:text-sm text-[#7a6f60] mt-0.5">
              Shown on the sign-in page under "View plans". Owners can compare Monthly, Yearly and One-time plans.
            </p>
          </div>
          <div className="grid grid-cols-2 sm:flex gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#d6cec3] bg-white hover:bg-[#faf7f2] px-3.5 py-2 text-xs font-semibold text-[#1f2421] cursor-pointer"
            >
              <Eye className="h-3.5 w-3.5" />
              Preview
            </button>
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-3.5 py-2 text-xs font-semibold text-white cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              Add plan
            </button>
          </div>
        </div>

        {isLoading ? (
          <div className="py-14 flex justify-center">
            <div className="h-7 w-7 animate-spin rounded-full border-[3px] border-[#1e382b] border-t-transparent" />
          </div>
        ) : plans.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#f3eee6] text-[#7a6f60]">
              <Layers className="h-6 w-6" />
            </div>
            <h4 className="mt-3 text-base font-semibold text-[#1f2421]">No plans yet</h4>
            <p className="mt-1 text-sm text-[#7a6f60]">Add a Monthly, Yearly or One-time plan to show it on the sign-in page.</p>
            <button
              type="button"
              onClick={openCreate}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-4 py-2 text-sm font-semibold text-white cursor-pointer"
            >
              <Plus className="h-4 w-4" />
              Add your first plan
            </button>
          </div>
        ) : (
          <div className="divide-y divide-[#efe9e0]">
            {grouped.map((g) => (
              <div key={g.cycle}>
                <p className="px-5 sm:px-6 pt-4 pb-1 text-[11px] font-bold uppercase tracking-wider text-[#9a8f80]">
                  {CYCLE_LABEL[g.cycle]}
                </p>
                <ul>
                  {g.items.map((p) => (
                    <li key={p.id} className="flex flex-col sm:flex-row sm:items-center gap-3 px-5 sm:px-6 py-3.5">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-sm font-semibold text-[#1f2421]">{p.name}</p>
                          {p.isPopular && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-1.5 py-px text-[10px] font-bold text-amber-800">
                              <Star className="h-3 w-3" /> Popular
                            </span>
                          )}
                          {!p.isActive && (
                            <span className="rounded-full bg-[#f3eee6] border border-[#e5ded4] px-1.5 py-px text-[10px] font-bold text-[#7a6f60]">
                              Hidden
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#7a6f60] mt-0.5">
                          {p.isCustomPrice ? (
                            <span className="font-semibold text-[#1e382b]">Custom pricing</span>
                          ) : (
                            <>
                              <span className="font-semibold text-[#1e382b]">{formatPlanPrice(p.price)}</span> {CYCLE_SUFFIX[p.billingCycle]}
                            </>
                          )}
                          {p.whatsappNumber ? ` · WhatsApp ${p.whatsappNumber}` : ""}
                          {p.features.length > 0 ? ` · ${p.features.length} feature${p.features.length === 1 ? "" : "s"}` : ""}
                        </p>
                      </div>
                      <div className="flex items-center gap-3">
                        <div className="flex items-center gap-2">
                          <Switch
                            checked={p.isActive}
                            onChange={() => toggleMutation.mutate(p)}
                            label={p.isActive ? "Hide plan" : "Show plan"}
                          />
                          <span className="text-xs text-[#7a6f60] w-12">{p.isActive ? "Visible" : "Hidden"}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => openEdit(p)}
                          aria-label="Edit plan"
                          title="Edit plan"
                          className="h-8 w-8 flex items-center justify-center rounded-lg text-[#5c5449] hover:bg-[#f3eee6] cursor-pointer"
                        >
                          <Pencil className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(p)}
                          aria-label="Delete plan"
                          title="Delete plan"
                          className="h-8 w-8 flex items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Create / edit */}
      <Modal
        isOpen={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? `Edit plan: ${editing.name}` : "Add plan"}
        maxWidth="max-w-lg"
      >
        <form onSubmit={handleSubmit} className="space-y-4">
          {formError && (
            <div className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-3 text-sm text-rose-800">
              <AlertCircle className="h-4 w-4 mt-0.5 shrink-0" />
              <span>{formError}</span>
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#1f2421] mb-1.5">Plan name</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
                placeholder="e.g. Standard"
                className={inputCls}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1f2421] mb-1.5">Billing</label>
              <select
                value={form.billingCycle}
                onChange={(e) => setForm({ ...form, billingCycle: e.target.value as BillingCycle })}
                className={`${inputCls} cursor-pointer`}
              >
                <option value="MONTHLY">Monthly</option>
                <option value="YEARLY">Yearly</option>
                <option value="ONE_TIME">One-time</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1f2421] mb-1.5">Price (PKR)</label>
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="any"
                required={!form.isCustomPrice}
                disabled={form.isCustomPrice}
                value={form.isCustomPrice ? "" : form.price}
                onChange={(e) => setForm({ ...form, price: e.target.value })}
                placeholder={form.isCustomPrice ? "Custom pricing" : "0"}
                className={`${inputCls} disabled:bg-[#f3eee6] disabled:text-[#a89f92]`}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#1f2421] mb-1.5">WhatsApp number for this plan</label>
              <input
                type="tel"
                value={form.whatsappNumber}
                onChange={(e) => setForm({ ...form, whatsappNumber: e.target.value })}
                placeholder="+92 300 1234567"
                className={inputCls}
              />
              <p className="mt-1 text-[11px] text-[#7a6f60]">
                Adds a "Contact support on WhatsApp" button that opens a chat with this number. Leave empty to hide it.
              </p>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#1f2421] mb-1.5">Short line under the price (optional)</label>
              <input
                type="text"
                maxLength={80}
                value={form.tagline}
                onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                placeholder="e.g. Unlimited users"
                className={inputCls}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#1f2421] mb-1.5">Short description (optional)</label>
              <input
                type="text"
                maxLength={300}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="e.g. Everything a single hall needs"
                className={inputCls}
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#1f2421] mb-1.5">Features (one per line)</label>
              <textarea
                rows={5}
                value={form.features}
                onChange={(e) => setForm({ ...form, features: e.target.value })}
                placeholder={"Unlimited bookings\nCustomer ledger & receipts\nIncome reports"}
                className={`${inputCls} resize-y`}
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#1f2421] mb-1.5">Display order</label>
              <input
                type="number"
                min="0"
                max="999"
                value={form.sortOrder}
                onChange={(e) => setForm({ ...form, sortOrder: e.target.value })}
                className={inputCls}
              />
            </div>
            <div className="flex flex-col justify-end gap-2.5">
              <label className="flex items-center justify-between gap-3 text-sm text-[#1f2421]">
                Visible on sign-in page
                <Switch checked={form.isActive} onChange={(v) => setForm({ ...form, isActive: v })} label="Visible" />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm text-[#1f2421]">
                Mark as "Most popular"
                <Switch checked={form.isPopular} onChange={(v) => setForm({ ...form, isPopular: v })} label="Most popular" />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm text-[#1f2421]">
                Custom pricing
                <Switch checked={form.isCustomPrice} onChange={(v) => setForm({ ...form, isCustomPrice: v })} label="Custom pricing" />
              </label>
              <label className="flex items-center justify-between gap-3 text-sm text-[#1f2421]">
                Show free-trial button
                <Switch checked={form.showTrial} onChange={(v) => setForm({ ...form, showTrial: v })} label="Show free-trial button" />
              </label>
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-[#e5ded4]">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="rounded-lg border border-[#d6cec3] bg-white px-4 py-2.5 text-sm font-semibold text-[#1f2421] hover:bg-[#f3eee6] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saveMutation.isPending}
              className="rounded-lg bg-[#1e382b] hover:bg-[#162a20] px-5 py-2.5 text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
            >
              {saveMutation.isPending ? "Saving…" : editing ? "Save changes" : "Create plan"}
            </button>
          </div>
        </form>
      </Modal>

      {/* Preview as owners see it */}
      <Modal isOpen={previewOpen} onClose={() => setPreviewOpen(false)} title="Preview: what owners see" maxWidth="max-w-4xl">
        <PlanCards plans={plans.filter((p) => p.isActive)} onTrial={() => {}} />
      </Modal>

      {/* Delete */}
      <Modal isOpen={!!deleteTarget} onClose={() => setDeleteTarget(null)} maxWidth="max-w-sm">
        {deleteTarget && (
          <div className="space-y-4 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-rose-200 bg-rose-50 text-rose-600">
              <Trash2 className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-base font-semibold text-[#1f2421]">Delete "{deleteTarget.name}"?</h3>
              <p className="mt-1 text-sm text-[#7a6f60]">
                It will disappear from the sign-in page. To hide it temporarily, turn it off instead.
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
