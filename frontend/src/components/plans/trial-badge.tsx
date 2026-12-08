"use client";

import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Sparkles, X } from "lucide-react";
import { Modal } from "@/components/ui/modal";
import { PlanCards } from "@/components/plans/plan-cards";
import { planApi, Plan } from "@/services/api/plan.api";

/**
 * Top-bar button for owners who signed up through the free trial:
 * "Free trial · 5 days left". Clicking it shows the plans with WhatsApp contact buttons.
 */
export function TrialBadge({ trialEndsAt }: { trialEndsAt?: string | null }) {
  const [open, setOpen] = useState(false);
  const { data: plans = [], isLoading } = useQuery<Plan[]>({
    queryKey: ["public-plans"],
    queryFn: async () => ((await planApi.listPublic()) as { plans: Plan[] }).plans,
    enabled: open,
    staleTime: 60_000,
  });

  if (!trialEndsAt) return null;
  const msLeft = new Date(trialEndsAt).getTime() - Date.now();
  const daysLeft = Math.max(0, Math.ceil(msLeft / 86_400_000));
  const ended = msLeft <= 0;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={ended ? "Your free trial has ended. View plans" : "View plans"}
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 sm:px-3 py-1 text-[11px] sm:text-xs font-bold transition cursor-pointer whitespace-nowrap ${
          ended
            ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
            : "border-[#c28e36]/50 bg-[#fdf3e0] text-[#7a5310] hover:bg-[#fbe7be]"
        }`}
      >
        <Sparkles className={`h-3.5 w-3.5 ${ended ? "text-rose-500" : "text-[#c28e36]"}`} />
        <span className="hidden sm:inline">{ended ? "Free trial ended" : "Free trial"}</span>
        {!ended && (
          <span>
            <span className="hidden sm:inline">· </span>
            {daysLeft} day{daysLeft === 1 ? "" : "s"} left
          </span>
        )}
        {ended && <span className="sm:hidden">Trial ended</span>}
      </button>

      <Modal isOpen={open} onClose={() => setOpen(false)} maxWidth="max-w-5xl" className="!bg-[#f9fafb]">
        <div className="relative space-y-5 sm:p-2">
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close plans"
            className="absolute -top-1 -right-1 rounded-lg p-1.5 text-[#6b7280] hover:text-[#111827] hover:bg-black/5 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
          <p className="text-center text-xs font-semibold text-[#7a5310]">
            {ended
              ? "Your free trial has ended. Pick a plan to keep using every feature."
              : `You're on the free trial: ${daysLeft} day${daysLeft === 1 ? "" : "s"} left.`}
          </p>
          {isLoading ? (
            <div className="py-12 flex justify-center">
              <div className="h-7 w-7 animate-spin rounded-full border-[3px] border-[#1e382b] border-t-transparent" />
            </div>
          ) : (
            <PlanCards plans={plans} />
          )}
        </div>
      </Modal>
    </>
  );
}
