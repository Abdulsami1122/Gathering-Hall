"use client";

import { useEffect, useState } from "react";
import { Lock, ShieldAlert } from "lucide-react";
import { useAuth } from "@/context/auth-context";
import { Modal } from "@/components/ui/modal";
import { ContactSuperAdminButton } from "@/components/plans/contact-super-admin";

function ExpiredContent({ ownerName }: { ownerName?: string }) {
  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-[#7f1d1d]">Your Free Trial Has Expired</h2>
        <p className="mt-1.5 text-sm text-[#4b5563] leading-relaxed">
          Your 7-day free trial has ended. Please contact our Super Admin team to continue using Gathering Hall.
        </p>
      </div>
      <div className="rounded-xl border border-[#e5ded4] bg-white p-4">
        <h3 className="text-sm font-bold text-[#1f2421]">Need Full Access?</h3>
        <p className="mt-0.5 text-sm text-[#6b7280]">Contact Super Admin for subscription activation.</p>
        <ContactSuperAdminButton ownerName={ownerName} className="mt-3 w-full sm:w-auto" />
      </div>
      <p className="flex items-start gap-2 text-xs text-[#6b7280]">
        <Lock className="h-3.5 w-3.5 mt-0.5 shrink-0" />
        Your data is safe. You can still sign in and view everything; creating and editing is disabled until your subscription is activated.
      </p>
    </div>
  );
}

/**
 * Shown to owners (and their staff) whose free trial ended without lifetime access:
 *  - a permanent banner at the top of the dashboard
 *  - a pop-up whenever the server refuses a change because of the expired trial
 * Hidden completely when Lifetime Access is on.
 */
export function TrialExpiredAlert() {
  const { user, isReadOnly } = useAuth();
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const onExpired = () => setOpen(true);
    window.addEventListener("trial-expired", onExpired);
    return () => window.removeEventListener("trial-expired", onExpired);
  }, []);

  if (!isReadOnly) return null;

  return (
    <>
      <div
        role="alert"
        className="mb-4 rounded-2xl border border-rose-200 bg-gradient-to-br from-rose-50 to-[#fff7f5] p-4 sm:p-5 shadow-2xs"
      >
        <div className="flex items-start gap-3 sm:gap-4">
          <div className="hidden sm:flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <ExpiredContent ownerName={user?.name} />
          </div>
        </div>
      </div>

      <Modal isOpen={open} onClose={() => setOpen(false)} maxWidth="max-w-md">
        <div className="space-y-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-rose-100 text-rose-600">
            <ShieldAlert className="h-5 w-5" />
          </div>
          <ExpiredContent ownerName={user?.name} />
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="w-full rounded-xl border border-[#d6cec3] bg-white py-2.5 text-sm font-semibold text-[#1f2421] hover:bg-[#f3eee6] cursor-pointer"
          >
            Close
          </button>
        </div>
      </Modal>
    </>
  );
}
