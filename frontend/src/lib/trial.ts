/** Tells the dashboard to show the "Your Free Trial Has Expired" pop-up (see TrialExpiredAlert). */
export function notifyTrialExpired(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new CustomEvent("trial-expired"));
}
