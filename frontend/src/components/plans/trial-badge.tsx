"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { CalendarDays, Clock, Sparkles, X } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import { Modal } from "@/components/ui/modal";
import { PlanCards } from "@/components/plans/plan-cards";
import { ContactSuperAdminButton } from "@/components/plans/contact-super-admin";
import { planApi, Plan } from "@/services/api/plan.api";

const DAY = 86_400_000;
const TZ = "Asia/Karachi";

const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString("en-GB", { timeZone: TZ, day: "2-digit", month: "short", year: "numeric" });
const fmtDateTime = (iso: string) =>
  new Date(iso).toLocaleString("en-GB", { timeZone: TZ, day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });

/**
 * Header badge for a hall owner on the free trial: "Trial Active · 7 Days Left" with the start date.
 * Counts down on its own (day 1 = 7 days left ... day 7 = 1 day left) and flips to the expired state
 * the moment the trial ends. Hidden for Lifetime Access and for owners whose trial has not started.
 */
export function TrialBadge() {
  const { user, refreshUser } = useAuth();
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // Re-check every minute so the countdown and the expiry update without a refresh
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(t);
  }, []);

  const endsMs = user?.trialEndsAt ? new Date(user.trialEndsAt).getTime() : null;
  const justEnded = Boolean(endsMs && endsMs <= now && user?.trialStatus === "ACTIVE");
  useEffect(() => {
    if (justEnded) void refreshUser(); // pick up the restriction from the server
  }, [justEnded, refreshUser]);

  const { data: plans = [], isLoading } = useQuery<Plan[]>({
    queryKey: ["public-plans"],
    queryFn: async () => ((await planApi.listPublic()) as { plans: Plan[] }).plans,
    enabled: open,
    staleTime: 60_000,
  });

  if (!user || user.role !== "HALL_OWNER" || user.isLifetimeAccess || !user.trialStartedAt || !endsMs) return null;

  const expired = endsMs <= now;
  const daysLeft = Math.max(1, Math.ceil((endsMs - now) / DAY));

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        title={expired ? "Your free trial has expired" : "Free trial details"}
        className={`inline-flex items-center gap-2 rounded-full border px-2.5 sm:px-3 py-1 text-left transition cursor-pointer ${
          expired
            ? "border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100"
            : "border-[#c28e36]/50 bg-[#fdf3e0] text-[#7a5310] hover:bg-[#fbe7be]"
        }`}
      >
        <Sparkles className={`h-3.5 w-3.5 shrink-0 ${expired ? "text-rose-500" : "text-[#c28e36]"}`} />
        <span className="leading-tight">
          <span className="block text-[11px] sm:text-xs font-bold whitespace-nowrap">
            {expired ? (
              "Trial Expired"
            ) : (
              <>
                <span className="hidden sm:inline">Trial Active · </span>
                {daysLeft} Day{daysLeft === 1 ? "" : "s"} Left
              </>
            )}
          </span>
          <span className="hidden sm:block text-[10px] font-medium opacity-75 whitespace-nowrap">
            Started {fmtDate(user.trialStartedAt)}
          </span>
        </span>
      </button>

      <Modal isOpen={open} onClose={() => setOpen(false)} maxWidth="max-w-5xl" className="!bg-[#f9fafb]">
        <div className="relative space-y-5 sm:p-2">
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close"
            className="absolute -top-1 -right-1 rounded-lg p-1.5 text-[#6b7280] hover:text-[#111827] hover:bg-black/5 cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>

          <div className="mx-auto max-w-md rounded-2xl border border-[#e5e7eb] bg-white p-5">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-base font-bold text-[#111827]">Free trial</h3>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
                  expired ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700"
                }`}
              >
                {expired ? "Expired" : "Active"}
              </span>
            </div>
            <dl className="mt-3 space-y-2 text-sm">
              <div className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-2 text-[#6b7280]"><Clock className="h-4 w-4" /> Remaining</dt>
                <dd className="font-semibold text-[#111827]">{expired ? "0 days" : `${daysLeft} day${daysLeft === 1 ? "" : "s"} left`}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-2 text-[#6b7280]"><CalendarDays className="h-4 w-4" /> Started</dt>
                <dd className="font-semibold text-[#111827]">{fmtDateTime(user.trialStartedAt)}</dd>
              </div>
              <div className="flex items-center justify-between gap-3">
                <dt className="flex items-center gap-2 text-[#6b7280]"><CalendarDays className="h-4 w-4" /> {expired ? "Ended" : "Ends"}</dt>
                <dd className="font-semibold text-[#111827]">{fmtDateTime(user.trialEndsAt!)}</dd>
              </div>
            </dl>
            <div className="mt-4 border-t border-[#e5e7eb] pt-4">
              <p className="text-sm font-semibold text-[#111827]">Need Full Access?</p>
              <p className="text-xs text-[#6b7280] mt-0.5">Contact Super Admin for subscription activation.</p>
              <ContactSuperAdminButton ownerName={user.name} className="mt-3 w-full" />
            </div>
            <p className="mt-3 text-[11px] text-[#9ca3af]">Dates shown in Pakistan time (Asia/Karachi).</p>
          </div>

          {isLoading ? (
            <div className="py-8 flex justify-center">
              <div className="h-7 w-7 animate-spin rounded-full border-[3px] border-[#1e382b] border-t-transparent" />
            </div>
          ) : plans.length > 0 ? (
            <PlanCards plans={plans} />
          ) : null}
        </div>
      </Modal>
    </>
  );
}
