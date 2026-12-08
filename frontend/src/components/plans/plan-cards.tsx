"use client";

import { useEffect, useMemo, useState } from "react";
import { Check, MessageCircle, Sparkles } from "lucide-react";
import { BillingCycle, CYCLE_LABEL, Plan, formatPlanPrice } from "@/services/api/plan.api";

const ORDER: BillingCycle[] = ["MONTHLY", "YEARLY", "ONE_TIME"];
const SHORT_SUFFIX: Record<BillingCycle, string> = { MONTHLY: "/month", YEARLY: "/year", ONE_TIME: "one-time" };

/** wa.me link for a plan's WhatsApp number. Local Pakistani numbers (03xx…) become 923xx…. */
export function whatsappLink(raw: string, planName: string): string {
  let digits = raw.replace(/[^0-9]/g, "");
  if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.startsWith("0")) digits = `92${digits.slice(1)}`;
  const text = encodeURIComponent(`Hi, I'm interested in the ${planName} plan for my hall.`);
  return `https://wa.me/${digits}?text=${text}`;
}

/**
 * Yearly saving shown on the switch: compares plans that exist with the same name
 * as both Monthly and Yearly (e.g. Standard 2,000/month vs 20,000/year → Save 17%).
 */
function yearlySaving(plans: Plan[]): number {
  let best = 0;
  for (const y of plans.filter((p) => p.billingCycle === "YEARLY" && !p.isCustomPrice)) {
    const m = plans.find(
      (p) => p.billingCycle === "MONTHLY" && !p.isCustomPrice && p.name.trim().toLowerCase() === y.name.trim().toLowerCase()
    );
    if (m && m.price > 0) best = Math.max(best, Math.round((1 - y.price / (m.price * 12)) * 100));
  }
  return best > 0 ? best : 0;
}

export function PlanCards({
  plans,
  onTrial,
  trialDays = 7,
  showHeader = true,
}: {
  plans: Plan[];
  /** Called by "Start free trial". Leave out to hide every trial button. */
  onTrial?: (plan: Plan) => void;
  trialDays?: number;
  showHeader?: boolean;
}) {
  const cycles = useMemo(() => ORDER.filter((c) => plans.some((p) => p.billingCycle === c)), [plans]);
  const [cycle, setCycle] = useState<BillingCycle | null>(cycles[0] ?? null);
  const saving = useMemo(() => yearlySaving(plans), [plans]);

  useEffect(() => {
    if (!cycle || !cycles.includes(cycle)) setCycle(cycles[0] ?? null);
  }, [cycles, cycle]);

  const visible = plans.filter((p) => p.billingCycle === cycle);

  return (
    <div className="space-y-6">
      {showHeader && (
        <div className="text-center">
          <h2 className="text-2xl font-extrabold tracking-tight text-[#111827]">Choose your plan</h2>
          <p className="mt-1 text-xs sm:text-sm text-[#6b7280]">
            {onTrial
              ? `Start a ${trialDays}-day free trial instantly, or contact support on WhatsApp for paid setup help.`
              : "Contact support on WhatsApp to upgrade or for paid setup help."}
          </p>
        </div>
      )}

      {plans.length === 0 ? (
        <div className="py-10 text-center">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#f3f4f6] text-[#6b7280]">
            <Sparkles className="h-6 w-6" />
          </div>
          <p className="mt-3 text-sm font-semibold text-[#111827]">Plans are coming soon</p>
        </div>
      ) : (
        <>
          {cycles.length > 1 && (
            <div className="flex justify-center">
              <div className="inline-flex items-center gap-1 rounded-full border border-[#e5e7eb] bg-white p-1 shadow-sm">
                {cycles.map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => setCycle(c)}
                    className={`inline-flex items-center gap-2 rounded-full px-4 py-1.5 text-[13px] font-semibold transition cursor-pointer ${
                      cycle === c ? "bg-[#111827] text-white" : "text-[#4b5563] hover:text-[#111827]"
                    }`}
                  >
                    {CYCLE_LABEL[c]}
                    {c === "YEARLY" && saving > 0 && (
                      <span className="rounded-full bg-[#22c55e] px-2 py-0.5 text-[11px] font-bold text-white">
                        Save {saving}%
                      </span>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          <div
            className={`grid gap-4 mx-auto ${
              visible.length === 1
                ? "grid-cols-1 max-w-[340px]"
                : visible.length === 2
                ? "grid-cols-1 md:grid-cols-2 max-w-[700px]"
                : "grid-cols-1 md:grid-cols-2 lg:grid-cols-3 max-w-[1020px]"
            }`}
          >
            {visible.map((p) => {
              const dark = p.isPopular;
              const showTrial = !!onTrial && p.showTrial;
              return (
                <div
                  key={p.id}
                  className={`relative flex flex-col rounded-2xl p-5 ${
                    dark ? "bg-[#111827] text-white shadow-xl" : "bg-white text-[#111827] border border-[#e5e7eb]"
                  }`}
                >
                  {p.isPopular && (
                    <span className="absolute -top-3 left-5 rounded-full bg-[#22c55e] px-3 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-white shadow">
                      Most popular
                    </span>
                  )}

                  <h3 className="text-lg font-extrabold tracking-tight">{p.name}</h3>
                  {p.description && (
                    <p className={`mt-1 text-xs ${dark ? "text-white/70" : "text-[#6b7280]"}`}>{p.description}</p>
                  )}

                  <div className="mt-3 flex items-baseline gap-1.5 flex-wrap">
                    <span className="text-2xl sm:text-[28px] font-extrabold tracking-tight">
                      {p.isCustomPrice ? "Custom" : formatPlanPrice(p.price)}
                    </span>
                    <span className={`text-xs font-semibold ${dark ? "text-white/60" : "text-[#6b7280]"}`}>
                      {p.isCustomPrice ? "pricing" : SHORT_SUFFIX[p.billingCycle]}
                    </span>
                  </div>

                  {p.tagline && (
                    <p className={`mt-3 text-xs ${dark ? "text-white/60" : "text-[#6b7280]"}`}>{p.tagline}</p>
                  )}
                  <div className={`mt-3 border-t ${dark ? "border-white/15" : "border-[#e5e7eb]"}`} />

                  {p.features.length > 0 && (
                    <ul className="mt-3 space-y-2 flex-1">
                      {p.features.map((f, i) => (
                        <li key={i} className="flex items-start gap-2.5 text-[13px]">
                          <span
                            className={`mt-px flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-full ${
                              dark ? "bg-white text-[#111827]" : "bg-[#dcfce7] text-[#16a34a]"
                            }`}
                          >
                            <Check className="h-3 w-3 stroke-[3]" />
                          </span>
                          <span className={dark ? "text-white/90" : "text-[#374151]"}>{f}</span>
                        </li>
                      ))}
                    </ul>
                  )}

                  <div className="mt-5 space-y-2">
                    {showTrial && (
                      <button
                        type="button"
                        onClick={() => onTrial?.(p)}
                        className={`w-full rounded-xl py-2.5 text-[13px] font-semibold transition cursor-pointer active:scale-[0.99] ${
                          dark ? "bg-[#f3f4f6] text-[#111827] hover:bg-white" : "bg-[#111827] text-white hover:bg-black"
                        }`}
                      >
                        Start {trialDays}-day free trial
                      </button>
                    )}
                    {p.whatsappNumber && (
                      <a
                        href={whatsappLink(p.whatsappNumber, p.name)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className={`w-full inline-flex items-center justify-center gap-2 rounded-xl py-2.5 text-[13px] font-semibold transition active:scale-[0.99] ${
                          showTrial
                            ? dark
                              ? "border border-white/25 text-white hover:bg-white/10"
                              : "border border-[#d1d5db] text-[#111827] hover:bg-[#f9fafb]"
                            : dark
                            ? "bg-[#f3f4f6] text-[#111827] hover:bg-white"
                            : "bg-[#111827] text-white hover:bg-black"
                        }`}
                      >
                        <MessageCircle className="h-4 w-4" />
                        Contact support on WhatsApp
                      </a>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
