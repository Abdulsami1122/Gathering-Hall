/**
 * Trial email logic test. Runs in MAIL_MAILER=log mode (nothing is really sent) against the real DB,
 * using throwaway users that are removed at the end.
 *
 *   npx tsx tests/trial-emails.test.ts
 */
process.env.MAIL_MAILER = "log";

let passed = 0;
let failed = 0;
function check(name: string, cond: boolean, extra?: unknown) {
  if (cond) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failed++;
    console.log(`  ✗ ${name}`, extra !== undefined ? JSON.stringify(extra) : "");
  }
}

async function main() {
  await import("../src/config/env.js");
  const { prisma } = await import("../src/config/prisma.js");
  const { hashPassword } = await import("../src/utils/password.js");
  const { ensureStaffSchema } = await import("../src/utils/staffSchema.js");
  const { runTrialEmailSweep } = await import("../src/services/trialEmail.service.js");

  await ensureStaffSchema();
  const stamp = Date.now();
  const pw = await hashPassword("TrialPass123");
  const HOUR = 3600_000;
  const mk = async (tag: string, endsInHours: number, status: "APPROVED" | "BLOCKED" = "APPROVED") => {
    const u = await prisma.user.create({
      data: { name: `Trial ${tag}`, email: `trial-${tag}-${stamp}@example.test`, phone: `03${String(stamp).slice(-8)}${tag.length}`, password: pw, role: "HALL_OWNER", status },
    });
    const ends = new Date(Date.now() + endsInHours * HOUR);
    await prisma.$executeRaw`UPDATE "users" SET "trialEndsAt" = (${ends.toISOString()}::timestamptz AT TIME ZONE 'UTC') WHERE id = ${u.id}`;
    return u.id;
  };

  const ids: string[] = [];
  try {
    console.log("=== Trial email sweep (log mode) ===");
    const fresh = await mk("fresh", 5 * 24); // 5 days left -> nothing yet
    const soon = await mk("soon", 20); // 20 hours left -> "ends tomorrow"
    const over = await mk("over", -2); // ended 2 hours ago -> "trial ended"
    const blocked = await mk("blocked", -2, "BLOCKED"); // blocked -> nothing
    ids.push(fresh, soon, over, blocked);

    const sent = async (id: string, template: string) =>
      prisma.auditLog.count({ where: { userId: id, action: "EMAIL_SENT", details: { path: ["template"], equals: template } } });

    const r1 = await runTrialEmailSweep({ onlyUserIds: ids });
    check("first run sends at least 1 reminder and 1 expiry", r1.reminders >= 1 && r1.expired >= 1, r1);
    check("5 days left: no email yet", (await sent(fresh, "TRIAL_ENDING_SOON")) === 0 && (await sent(fresh, "TRIAL_EXPIRED")) === 0);
    check("20 hours left: 'ends tomorrow' sent once", (await sent(soon, "TRIAL_ENDING_SOON")) === 1);
    check("ended: 'trial has ended' sent once", (await sent(over, "TRIAL_EXPIRED")) === 1);
    check("ended: no late 'ends tomorrow' email", (await sent(over, "TRIAL_ENDING_SOON")) === 0);
    check("blocked owner gets nothing", (await sent(blocked, "TRIAL_EXPIRED")) === 0);

    await runTrialEmailSweep({ onlyUserIds: ids });
    check("second run sends no duplicates", (await sent(soon, "TRIAL_ENDING_SOON")) === 1 && (await sent(over, "TRIAL_EXPIRED")) === 1);

    // time passes: the "soon" trial ends -> it now gets the expiry email too
    await prisma.$executeRaw`UPDATE "users" SET "trialEndsAt" = ((NOW() AT TIME ZONE 'UTC') - INTERVAL '1 minute') WHERE id = ${soon}`;
    await runTrialEmailSweep({ onlyUserIds: ids });
    check("after it ends, the reminded owner gets 'trial has ended' once", (await sent(soon, "TRIAL_EXPIRED")) === 1);
  } finally {
    await prisma.auditLog.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
