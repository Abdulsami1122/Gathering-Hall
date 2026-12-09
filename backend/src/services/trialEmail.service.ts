import { prisma } from "../config/prisma.js";
import { adminNotifyAddress, isMailConfigured, sendMail, sendMailInBackground } from "../utils/mailer.js";
import {
  adminNewSignupEmail,
  trialEndingEmail,
  trialExpiredEmail,
  trialWelcomeEmail,
  SupportContacts,
} from "../utils/email-templates.js";
import { settingsService } from "./settings.service.js";
import { ensureStaffSchema } from "../utils/staffSchema.js";

async function supportContacts(): Promise<SupportContacts | undefined> {
  try {
    return await settingsService.getPublicSupport();
  } catch {
    return undefined;
  }
}

/**
 * Right after a new owner account is created the Super Admin gets "New owner signed up".
 * (The owner's welcome / trial-started email goes out at their first sign-in, when the trial begins.)
 * Runs in the background: registration never waits for, or fails because of, email.
 */
export function sendSignupEmails(user: {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  createdAt: Date;
  trialEndsAt: Date | null;
}): void {
  void (async () => {
    const support = await supportContacts();
    void support;
    const admin = adminNotifyAddress();
    if (admin) {
      const a = adminNewSignupEmail(user);
      sendMailInBackground({ to: admin, ...a, template: "ADMIN_NEW_SIGNUP", userId: user.id });
    }
  })();
}

/** The owner's first sign-in just started their 7-day trial: send the welcome / trial-started email. */
export function sendTrialStartedEmail(user: { id: string; name: string; email: string; trialEndsAt: Date }): void {
  void (async () => {
    const support = await supportContacts();
    const m = trialWelcomeEmail(user.name, user.trialEndsAt, support);
    sendMailInBackground({ to: user.email, ...m, template: "TRIAL_WELCOME", userId: user.id });
  })();
}

type TrialRow = { id: string; name: string; email: string; trialEndsAt: Date };

/**
 * Sends each trial owner, exactly once:
 *  - "Your free trial ends tomorrow" when less than 24 hours are left (day 6)
 *  - "Your free trial has ended" once the trial is over (day 7)
 * A send is recorded only when it succeeds, so a temporary SMTP failure is retried on the next run.
 * Blocked and deleted owners are skipped.
 */
export async function runTrialEmailSweep(opts?: {
  /** Tests only: limit the sweep to these users so real owners are never touched. */
  onlyUserIds?: string[];
}): Promise<{ reminders: number; expired: number }> {
  const allowed = (id: string) => !opts?.onlyUserIds || opts.onlyUserIds.includes(id);
  if (!isMailConfigured()) return { reminders: 0, expired: 0 };
  await ensureStaffSchema();
  const support = await supportContacts();
  let reminders = 0;
  let expired = 0;

  // trialEndsAt is stored as UTC wall time (the database itself runs on Pakistan time)
  const expiredRows = await prisma.$queryRaw<TrialRow[]>`
    SELECT id, name, email, "trialEndsAt"
    FROM "users"
    WHERE "trialEndsAt" IS NOT NULL
      AND "trialExpiredSentAt" IS NULL
      AND "trialEndsAt" <= (NOW() AT TIME ZONE 'UTC')
      AND "deletedAt" IS NULL
      AND COALESCE("isLifetimeAccess", false) = false
      AND status = 'APPROVED'::"OwnerStatus"
      AND COALESCE("isStaff", false) = false
  `;
  for (const u of expiredRows.filter((r) => allowed(r.id))) {
    const m = trialExpiredEmail(u.name, support);
    if (await sendMail({ to: u.email, ...m, template: "TRIAL_EXPIRED", userId: u.id })) {
      // An expired trial needs no "ends tomorrow" email any more either
      await prisma.$executeRaw`
        UPDATE "users"
        SET "trialExpiredSentAt" = (NOW() AT TIME ZONE 'UTC'),
            "trialReminderSentAt" = COALESCE("trialReminderSentAt", (NOW() AT TIME ZONE 'UTC'))
        WHERE id = ${u.id}
      `;
      expired++;
    }
  }

  const reminderRows = await prisma.$queryRaw<TrialRow[]>`
    SELECT id, name, email, "trialEndsAt"
    FROM "users"
    WHERE "trialEndsAt" IS NOT NULL
      AND "trialReminderSentAt" IS NULL
      AND "trialEndsAt" > (NOW() AT TIME ZONE 'UTC')
      AND "trialEndsAt" <= (NOW() AT TIME ZONE 'UTC') + INTERVAL '24 hours'
      AND "deletedAt" IS NULL
      AND COALESCE("isLifetimeAccess", false) = false
      AND status = 'APPROVED'::"OwnerStatus"
      AND COALESCE("isStaff", false) = false
  `;
  for (const u of reminderRows.filter((r) => allowed(r.id))) {
    const m = trialEndingEmail(u.name, u.trialEndsAt, support);
    if (await sendMail({ to: u.email, ...m, template: "TRIAL_ENDING_SOON", userId: u.id })) {
      await prisma.$executeRaw`UPDATE "users" SET "trialReminderSentAt" = (NOW() AT TIME ZONE 'UTC') WHERE id = ${u.id}`;
      reminders++;
    }
  }

  if (reminders || expired) {
    console.log(`[trial-emails] Sent ${reminders} "ends tomorrow" and ${expired} "trial ended" email(s).`);
  }
  return { reminders, expired };
}

let timer: NodeJS.Timeout | null = null;

/** Checks every 15 minutes (and once shortly after startup). */
export function startTrialEmailScheduler(): void {
  if (timer) return;
  const run = () => runTrialEmailSweep().catch((err) => console.error("[trial-emails] sweep failed:", err));
  setTimeout(run, 20_000);
  timer = setInterval(run, 15 * 60 * 1000);
  console.log("✓ Trial email scheduler initialized (every 15 minutes)");
}
