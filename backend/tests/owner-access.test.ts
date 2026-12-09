/**
 * End-to-end test for owner sign-up + Super Admin access control.
 * Runs against a REAL running backend (default http://localhost:5055) and the real DB,
 * using throwaway users that are deleted at the end.
 *
 *   PORT=5055 npm run dev      (terminal 1)
 *   npx tsx tests/owner-access.test.ts   (terminal 2)
 */
import "../src/config/env.js"; // loads .env.local first
import { prisma } from "../src/config/prisma.js";
import { hashPassword } from "../src/utils/password.js";
import { Role, OwnerStatus } from "@prisma/client";

const BASE = process.env.TEST_BASE_URL || "http://localhost:5055/api";
const stamp = Date.now();
const ownerEmail = `test-owner-${stamp}@example.test`;
const ownerPhone = `0399${String(stamp).slice(-7)}`;
const ownerPass = "TestPass123";
const adminEmail = `test-admin-${stamp}@example.test`;
const adminPass = "AdminPass123";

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

async function call(method: string, path: string, body?: unknown, token?: string) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  let json: any = null;
  try {
    json = await res.json();
  } catch {}
  return { status: res.status, json };
}

async function main() {
  console.log(`=== Owner access test against ${BASE} ===`);

  // Temporary super admin
  const admin = await prisma.user.create({
    data: {
      name: "Test Admin",
      email: adminEmail,
      phone: `0388${String(stamp).slice(-7)}`,
      password: await hashPassword(adminPass),
      role: Role.SUPER_ADMIN,
      status: OwnerStatus.APPROVED,
    },
  });

  let ownerId: string | undefined;
  let policyUserId: string | undefined;
  let binOwnerId: string | undefined;
  const paymentIds: string[] = [];
  const planIds: string[] = [];
  let trialUserId: string | undefined;
  let adminMadeId: string | undefined;
  try {
    console.log("\n[1] Owner registration is instant (no pending)");
    const reg = await call("POST", "/auth/register", {
      name: "Test Owner",
      email: ownerEmail,
      phone: ownerPhone,
      password: ownerPass,
    });
    check("register returns 201", reg.status === 201, reg);
    check("new owner status is APPROVED", reg.json?.data?.user?.status === "APPROVED", reg.json?.data?.user);
    ownerId = reg.json?.data?.user?.id;

    const dup = await call("POST", "/auth/register", {
      name: "Test Owner",
      email: ownerEmail,
      phone: ownerPhone,
      password: ownerPass,
    });
    check("duplicate registration -> 409", dup.status === 409, dup);

    console.log("\n[2] Owner can sign in directly");
    const bad = await call("POST", "/auth/login", { email: ownerEmail, password: "wrong-pass" });
    check("wrong password -> 401", bad.status === 401, bad);
    const login = await call("POST", "/auth/login", { email: ownerEmail, password: ownerPass });
    check("owner login -> 200", login.status === 200, login);
    const ownerToken: string = login.json?.data?.token;
    check("owner receives token", !!ownerToken);
    const halls = await call("GET", "/halls", undefined, ownerToken);
    check("owner can use dashboard API (GET /halls) -> 200", halls.status === 200, halls);

    console.log("\n[3] Super Admin sees the new sign-up");
    const adminLogin = await call("POST", "/auth/login", { email: adminEmail, password: adminPass });
    check("super admin login -> 200", adminLogin.status === 200, adminLogin);
    const adminToken: string = adminLogin.json?.data?.token;

    const sum1 = await call("GET", "/owners/summary", undefined, adminToken);
    check("summary -> 200", sum1.status === 200, sum1);
    const s1 = sum1.json?.data?.summary;
    check("summary has counts", s1 && typeof s1.total === "number" && s1.newSignups >= 1 && s1.active >= 1, s1);

    const fresh = await call("GET", `/owners?newOnly=true&search=${encodeURIComponent(ownerEmail)}`, undefined, adminToken);
    const row = fresh.json?.data?.owners?.find((o: any) => o.id === ownerId);
    check("owner appears in new sign-ups", !!row, fresh.json);
    check("row flagged isNew", row?.isNew === true, row);
    check("row has lastLoginAt after login", !!row?.lastLoginAt, row);
    check("row isRecentlyActive", row?.isRecentlyActive === true, row);
    check("row status APPROVED", row?.status === "APPROVED", row);

    console.log("\n[4] Super Admin blocks the owner");
    const block = await call("PATCH", `/owners/${ownerId}/status`, { status: "BLOCKED" }, adminToken);
    check("block -> 200", block.status === 200 && block.json?.data?.owner?.status === "BLOCKED", block);
    const halls2 = await call("GET", "/halls", undefined, ownerToken);
    check("blocked owner's existing token is rejected -> 403", halls2.status === 403, halls2);
    const login2 = await call("POST", "/auth/login", { email: ownerEmail, password: ownerPass });
    check("blocked owner cannot sign in -> 403", login2.status === 403, login2);
    check("message says BLOCKED", /blocked/i.test(login2.json?.message || ""), login2.json);
    const tokens = await prisma.refreshToken.count({ where: { userId: ownerId } });
    check("owner's refresh tokens revoked", tokens === 0, tokens);

    const blockedList = await call("GET", `/owners?status=BLOCKED&search=${encodeURIComponent(ownerEmail)}`, undefined, adminToken);
    check("owner listed under Blocked", !!blockedList.json?.data?.owners?.find((o: any) => o.id === ownerId), blockedList.json);
    const sum2 = await call("GET", "/owners/summary", undefined, adminToken);
    check("blocked count increased", sum2.json?.data?.summary?.blocked === (s1.blocked + 1), sum2.json?.data?.summary);

    console.log("\n[5] Super Admin unblocks the owner");
    const unblock = await call("PATCH", `/owners/${ownerId}/status`, { status: "APPROVED" }, adminToken);
    check("unblock -> 200", unblock.status === 200 && unblock.json?.data?.owner?.status === "APPROVED", unblock);
    const login3 = await call("POST", "/auth/login", { email: ownerEmail, password: ownerPass });
    check("owner can sign in again -> 200", login3.status === 200, login3);
    const halls3 = await call("GET", "/halls", undefined, login3.json?.data?.token);
    check("owner API works again -> 200", halls3.status === 200, halls3);

    console.log("\n[6] Access control");
    const forbidden = await call("GET", "/owners/summary", undefined, login3.json?.data?.token);
    check("owner cannot read Super Admin summary -> 403", forbidden.status === 403, forbidden);
    const forbidden2 = await call("PATCH", `/owners/${ownerId}/status`, { status: "BLOCKED" }, login3.json?.data?.token);
    check("owner cannot block anyone -> 403", forbidden2.status === 403, forbidden2);
    const anon = await call("GET", "/owners/summary");
    check("anonymous -> 401", anon.status === 401, anon);
    const invalid = await call("PATCH", `/owners/${ownerId}/status`, { status: "NOPE" }, adminToken);
    check("invalid status -> 400", invalid.status === 400, invalid);
    // restrict statuses: PENDING is no longer a valid state
    const pend = await call("PATCH", `/owners/${ownerId}/status`, { status: "PENDING" }, adminToken);
    check("PENDING status is rejected -> 400", pend.status === 400, pend);
    const missing = await call("PATCH", `/owners/00000000-0000-0000-0000-000000000000/status`, { status: "BLOCKED" }, adminToken);
    check("unknown owner -> 500-free clean error (404/400)", missing.status === 404 || missing.status === 400, missing);
    const detail = await call("GET", `/owners/${ownerId}`, undefined, adminToken);
    check("owner detail returns the REQUESTED owner", detail.json?.data?.owner?.id === ownerId, detail.json);

    console.log("\n[7] Security settings are enforced");
    const cur = (await call("GET", "/settings/system", undefined, adminToken)).json?.data?.settings;
    const full = {
      platformName: cur.platformName,
      supportPhone: cur.supportPhone,
      supportWhatsApp: cur.supportWhatsApp,
      supportEmail: cur.supportEmail,
      maintenanceMode: cur.maintenanceMode,
      minPasswordLength: cur.minPasswordLength,
    };
    try {
      // 7a. minimum password length
      await call("PUT", "/settings/system", { ...full, minPasswordLength: 10 }, adminToken);
      const polEmail = `policy-${stamp}@example.test`;
      const polPhone = `0377${String(stamp).slice(-7)}`;
      const shortReg = await call("POST", "/auth/register", { name: "Policy Test", email: polEmail, phone: polPhone, password: "short1234" });
      check("password below configured minimum is rejected -> 400", shortReg.status === 400, shortReg);
      const longReg = await call("POST", "/auth/register", { name: "Policy Test", email: polEmail, phone: polPhone, password: "longenough1234" });
      check("password meeting the minimum is accepted -> 201", longReg.status === 201, longReg);
      policyUserId = longReg.json?.data?.user?.id;
      await call("PUT", "/settings/system", { ...full, minPasswordLength: cur.minPasswordLength }, adminToken);

      // 7b. maintenance mode
      await call("PUT", "/settings/system", { ...full, maintenanceMode: true }, adminToken);
      const mLogin = await call("POST", "/auth/login", { email: ownerEmail, password: ownerPass });
      check("owner login during maintenance -> 503", mLogin.status === 503, mLogin);
      const mTok = await call("GET", "/halls", undefined, login3.json?.data?.token);
      check("owner API during maintenance -> 503", mTok.status === 503, mTok);
      const aLogin = await call("POST", "/auth/login", { email: adminEmail, password: adminPass });
      check("super admin still signs in during maintenance -> 200", aLogin.status === 200, aLogin);
      await call("PUT", "/settings/system", { ...full, maintenanceMode: false }, adminToken);
      const back = await call("POST", "/auth/login", { email: ownerEmail, password: ownerPass });
      check("owner login works again after maintenance -> 200", back.status === 200, back);
    } finally {
      await call("PUT", "/settings/system", full, adminToken); // always restore the real settings
    }

    console.log("\n[8] Super admin changes own password");
    const wrong = await call("PUT", "/auth/password", { currentPassword: "nope", newPassword: "NewAdminPass123" }, adminToken);
    check("wrong current password -> 400", wrong.status === 400, wrong);
    const same = await call("PUT", "/auth/password", { currentPassword: adminPass, newPassword: adminPass }, adminToken);
    check("same password -> 400", same.status === 400, same);
    const okPw = await call("PUT", "/auth/password", { currentPassword: adminPass, newPassword: "NewAdminPass123" }, adminToken);
    check("password change -> 200", okPw.status === 200, okPw);
    const oldLogin = await call("POST", "/auth/login", { email: adminEmail, password: adminPass });
    check("old password no longer works -> 401", oldLogin.status === 401, oldLogin);
    const newLogin = await call("POST", "/auth/login", { email: adminEmail, password: "NewAdminPass123" });
    check("new password works -> 200", newLogin.status === 200, newLogin);

    console.log("\n[9] Delete owner -> recycle bin -> restore / delete forever");
    const bEmail = `bin-${stamp}@example.test`;
    const bPhone = `0355${String(stamp).slice(-7)}`;
    const bReg = await call("POST", "/auth/register", { name: "Bin Owner", email: bEmail, phone: bPhone, password: "BinOwner123" });
    binOwnerId = bReg.json?.data?.user?.id;
    const bLogin = await call("POST", "/auth/login", { email: bEmail, password: "BinOwner123" });
    const bToken: string = bLogin.json?.data?.token;
    // give the owner a hall, a customer and a booking so we can prove the data follows the owner
    const hall = await prisma.hall.create({
      data: { ownerId: binOwnerId!, name: "Bin Hall", city: "X", area: "Y", address: "Z", capacity: 100, priceWeekday: 1, priceWeekend: 1 },
    });
    const cust = await prisma.customer.create({ data: { ownerId: binOwnerId!, name: "C", phone: "0300000000" } });
    await prisma.booking.create({
      data: {
        bookingNumber: `BIN-${stamp}`, hallId: hall.id, customerId: cust.id, customerName: "C", customerPhone: "0300000000",
        eventDate: "2030-01-01", totalAmount: 100, remainingAmount: 100,
      },
    });

    const before = (await call("GET", "/owners/summary", undefined, adminToken)).json?.data?.summary;
    const notOwner = await call("DELETE", `/owners/${binOwnerId}`, undefined, bToken);
    check("an owner cannot delete owners -> 403", notOwner.status === 403, notOwner);
    const del = await call("DELETE", `/owners/${binOwnerId}`, undefined, adminToken);
    check("delete owner -> 200", del.status === 200, del);
    const afterSum = (await call("GET", "/owners/summary", undefined, adminToken)).json?.data?.summary;
    check("owner count drops by one", afterSum.total === before.total - 1, { before, afterSum });
    const listAll = await call("GET", `/owners?search=${encodeURIComponent(bEmail)}`, undefined, adminToken);
    check("deleted owner hidden from owner lists", (listAll.json?.data?.owners || []).length === 0, listAll.json);
    const gone = await call("GET", `/owners/${binOwnerId}`, undefined, adminToken);
    check("deleted owner detail -> 404", gone.status === 404, gone);
    const bLogin2 = await call("POST", "/auth/login", { email: bEmail, password: "BinOwner123" });
    check("deleted owner cannot sign in -> 403", bLogin2.status === 403, bLogin2);
    const bApi = await call("GET", "/halls", undefined, bToken);
    check("deleted owner's old session is rejected -> 403", bApi.status === 403, bApi);

    const bin = await call("GET", "/owners/recycle-bin", undefined, adminToken);
    const binRow = bin.json?.data?.owners?.find((o: any) => o.id === binOwnerId);
    check("owner appears in recycle bin", !!binRow, bin.json);
    check("bin shows hall + booking counts", binRow?.hallsCount === 1 && binRow?.bookingsCount === 1, binRow);
    const binForbidden = await call("GET", "/owners/recycle-bin", undefined, login3.json?.data?.token);
    check("owner cannot see the recycle bin -> 403", binForbidden.status === 403, binForbidden);

    const purgeLive = await call("DELETE", `/owners/${ownerId}/permanent`, undefined, adminToken);
    check("cannot permanently delete an owner that is not in the bin -> 404", purgeLive.status === 404, purgeLive);

    const restore = await call("POST", `/owners/${binOwnerId}/restore`, undefined, adminToken);
    check("restore -> 200", restore.status === 200 && restore.json?.data?.owner?.status === "APPROVED", restore);
    const listBack = await call("GET", `/owners?search=${encodeURIComponent(bEmail)}`, undefined, adminToken);
    check("restored owner is back in the owner list", (listBack.json?.data?.owners || []).length === 1, listBack.json);
    const bLogin3 = await call("POST", "/auth/login", { email: bEmail, password: "BinOwner123" });
    check("restored owner can sign in again -> 200", bLogin3.status === 200, bLogin3);
    const hallAfter = await prisma.hall.count({ where: { ownerId: binOwnerId! } });
    check("owner data was kept", hallAfter === 1, hallAfter);

    // a blocked owner stays blocked after delete + restore
    await call("PATCH", `/owners/${binOwnerId}/status`, { status: "BLOCKED" }, adminToken);
    await call("DELETE", `/owners/${binOwnerId}`, undefined, adminToken);
    await call("POST", `/owners/${binOwnerId}/restore`, undefined, adminToken);
    const stillBlocked = await call("GET", `/owners/${binOwnerId}`, undefined, adminToken);
    check("blocked owner is still blocked after restore", stillBlocked.json?.data?.owner?.status === "BLOCKED", stillBlocked.json);

    await call("DELETE", `/owners/${binOwnerId}`, undefined, adminToken);
    const purge = await call("DELETE", `/owners/${binOwnerId}/permanent`, undefined, adminToken);
    check("delete forever -> 200", purge.status === 200, purge);
    check("owner row is gone", (await prisma.user.findUnique({ where: { id: binOwnerId! } })) === null);
    check("their hall, customer and booking are gone", (await prisma.hall.count({ where: { id: hall.id } })) === 0 && (await prisma.booking.count({ where: { bookingNumber: `BIN-${stamp}` } })) === 0);
    binOwnerId = undefined;

    console.log("\n[10] Owner payments ledger (Super Admin)");
    const base = (await call("GET", "/owner-payments/summary", undefined, adminToken)).json?.data?.summary;
    const noAuth = await call("POST", "/owner-payments", { ownerId, amount: 100 }, login3.json?.data?.token);
    check("an owner cannot record payments -> 403", noAuth.status === 403, noAuth);
    const noAmt = await call("POST", "/owner-payments", { ownerId }, adminToken);
    check("missing amount -> 400", noAmt.status === 400, noAmt);
    const zero = await call("POST", "/owner-payments", { ownerId, amount: 0 }, adminToken);
    check("zero amount -> 400", zero.status === 400, zero);
    const noOwner = await call("POST", "/owner-payments", { amount: 50 }, adminToken);
    check("missing owner -> 400", noOwner.status === 400, noOwner);
    const badOwner = await call("POST", "/owner-payments", { ownerId: "00000000-0000-0000-0000-000000000000", amount: 50 }, adminToken);
    check("unknown owner -> 404", badOwner.status === 404, badOwner);
    const badDate = await call("POST", "/owner-payments", { ownerId, amount: 50, paidOn: "12/05/2026" }, adminToken);
    check("bad date format -> 400", badDate.status === 400, badDate);

    const p1 = await call("POST", "/owner-payments", { ownerId, amount: 15000, note: "December fee" }, adminToken);
    check("record payment -> 201", p1.status === 201 && p1.json?.data?.payment?.amount === 15000, p1);
    check("payment stores owner name + today's date", p1.json?.data?.payment?.ownerName === "Test Owner" && /^\d{4}-\d{2}-\d{2}$/.test(p1.json?.data?.payment?.paidOn), p1.json?.data?.payment);
    const p2 = await call("POST", "/owner-payments", { ownerId, amount: 2500.5, paidOn: "2026-01-15" }, adminToken);
    check("payment with a past date -> 201", p2.status === 201 && p2.json?.data?.payment?.paidOn === "2026-01-15", p2);
    paymentIds.push(p1.json?.data?.payment?.id, p2.json?.data?.payment?.id);

    const sum = (await call("GET", "/owner-payments/summary", undefined, adminToken)).json?.data?.summary;
    check("total received increased by both payments", Math.abs(sum.totalReceived - (base.totalReceived + 17500.5)) < 0.01, { base, sum });
    check("payments count +2", sum.paymentsCount === base.paymentsCount + 2, sum);
    const mine = sum.perOwner.find((o: any) => o.ownerId === ownerId);
    check("per-owner total + count correct", mine && Math.abs(mine.total - 17500.5) < 0.01 && mine.count === 2, mine);
    const hist = await call("GET", `/owner-payments?ownerId=${ownerId}`, undefined, adminToken);
    const hp = hist.json?.data?.payments || [];
    check("history lists both, newest date first", hp.length === 2 && hp[0].id === p1.json?.data?.payment?.id, hp);

    const delPay = await call("DELETE", `/owner-payments/${p2.json?.data?.payment?.id}`, undefined, adminToken);
    check("delete a payment -> 200", delPay.status === 200, delPay);
    const delAgain = await call("DELETE", `/owner-payments/${p2.json?.data?.payment?.id}`, undefined, adminToken);
    check("deleting twice -> 404", delAgain.status === 404, delAgain);
    const sumAfterDel = (await call("GET", "/owner-payments/summary", undefined, adminToken)).json?.data?.summary;
    check("total drops after delete", Math.abs(sumAfterDel.totalReceived - (base.totalReceived + 15000)) < 0.01, sumAfterDel);

    console.log("\n[11] HOLD bookings never auto-expire");
    const hHall = await prisma.hall.create({
      data: { ownerId: ownerId!, name: "Hold Hall", city: "X", area: "Y", address: "Z", capacity: 50, priceWeekday: 1, priceWeekend: 1 },
    });
    const ownerTok: string = (await call("POST", "/auth/login", { email: ownerEmail, password: ownerPass })).json?.data?.token;
    const holdBody = { hallId: hHall.id, customerName: "Hold Customer", customerPhone: "03001112222", eventDate: "2031-03-03", totalAmount: 100000, advanceAmount: 10000, status: "HOLD", session: "DAY" };
    const hold = await call("POST", "/bookings", holdBody, ownerTok);
    const hb = hold.json?.data?.booking;
    check("owner can create a HOLD -> 201", hold.status === 201 && hb?.status === "HOLD", hold);
    check("HOLD has no expiry time", hb?.holdExpiresAt === null || hb?.holdExpiresAt === undefined, hb);
    const dbRow = await prisma.booking.findUnique({ where: { id: hb.id }, select: { holdExpiresAt: true, status: true } });
    check("database also has no expiry on the HOLD", dbRow?.holdExpiresAt === null && dbRow?.status === "HOLD", dbRow);
    const dupHold = await call("POST", "/bookings", { ...holdBody, customerName: "Other" }, ownerTok);
    check("held date stays locked for other bookings -> 409/400", dupHold.status === 409 || dupHold.status === 400, dupHold);
    const ext = await call("PATCH", `/bookings/${hb.id}/hold`, { additionalHours: 24 }, ownerTok);
    check("the old 'extend hold' endpoint no longer exists -> 404", ext.status === 404, ext);
    const cancelHold = await call("PATCH", `/bookings/${hb.id}/cancel`, { reason: "Customer changed mind", confirmed: true }, ownerTok);
    check("owner can still cancel a HOLD manually -> 200", cancelHold.status === 200, cancelHold);
    const reHold = await call("POST", "/bookings", { ...holdBody, customerName: "Next Customer" }, ownerTok);
    check("date is free again after the manual cancel -> 201", reHold.status === 201, reHold);

    console.log("\n[12] Subscription plans (Super Admin managed, public list)");
    const anonList = await call("GET", "/plans");
    check("anyone can read the public plan list -> 200", anonList.status === 200 && Array.isArray(anonList.json?.data?.plans), anonList);
    const anonCreate = await call("POST", "/plans", { name: "X", billingCycle: "MONTHLY", price: 1 });
    check("anonymous cannot create plans -> 401", anonCreate.status === 401, anonCreate);
    const ownerCreate = await call("POST", "/plans", { name: "Owner Plan", billingCycle: "MONTHLY", price: 1 }, ownerTok);
    check("an owner cannot create plans -> 403", ownerCreate.status === 403, ownerCreate);
    const badCycle = await call("POST", "/plans", { name: "Bad", billingCycle: "WEEKLY", price: 1 }, adminToken);
    check("unknown billing cycle -> 400", badCycle.status === 400, badCycle);
    const negPrice = await call("POST", "/plans", { name: "Neg", billingCycle: "YEARLY", price: -5 }, adminToken);
    check("negative price -> 400", negPrice.status === 400, negPrice);

    const pm = await call("POST", "/plans", { name: `Test Monthly ${stamp}`, billingCycle: "MONTHLY", price: 4999, features: ["Bookings", " ", "Reports"], isPopular: true }, adminToken);
    const pmId = pm.json?.data?.plan?.id;
    planIds.push(pmId);
    check("create monthly plan -> 201", pm.status === 201 && pm.json?.data?.plan?.price === 4999, pm);
    check("blank features are dropped", JSON.stringify(pm.json?.data?.plan?.features) === JSON.stringify(["Bookings", "Reports"]), pm.json?.data?.plan);
    const py = await call("POST", "/plans", { name: `Test Yearly ${stamp}`, billingCycle: "YEARLY", price: 49999, isActive: false }, adminToken);
    planIds.push(py.json?.data?.plan?.id);
    const pub = (await call("GET", "/plans")).json?.data?.plans || [];
    check("active plan is shown publicly", pub.some((p: any) => p.id === pmId), pub);
    check("inactive plan is hidden publicly", !pub.some((p: any) => p.id === py.json?.data?.plan?.id), pub);
    const all = (await call("GET", "/plans/all", undefined, adminToken)).json?.data?.plans || [];
    check("super admin sees inactive plans too", all.some((p: any) => p.id === py.json?.data?.plan?.id), all);
    const ownerAll = await call("GET", "/plans/all", undefined, ownerTok);
    check("owner cannot see the admin plan list -> 403", ownerAll.status === 403, ownerAll);
    const upd = await call("PUT", `/plans/${pmId}`, { price: 5999, name: `Test Monthly+ ${stamp}` }, adminToken);
    check("update plan -> 200 and values change", upd.status === 200 && upd.json?.data?.plan?.price === 5999 && upd.json?.data?.plan?.billingCycle === "MONTHLY", upd);
    const planDel = await call("DELETE", `/plans/${pmId}`, undefined, adminToken);
    check("delete plan -> 200", planDel.status === 200, planDel);
    const planDelAgain = await call("DELETE", `/plans/${pmId}`, undefined, adminToken);
    check("deleting twice -> 404", planDelAgain.status === 404, planDelAgain);

    console.log("\n[13] Plan WhatsApp/custom pricing + free-trial accounts");
    const badWa = await call("POST", "/plans", { name: "Bad WA", billingCycle: "MONTHLY", price: 1, whatsappNumber: "call me" }, adminToken);
    check("invalid WhatsApp number -> 400", badWa.status === 400, badWa);
    const ent = await call("POST", "/plans", {
      name: `Test Enterprise ${stamp}`, billingCycle: "MONTHLY", price: 0, isCustomPrice: true, showTrial: false,
      tagline: "Unlimited users & locations", whatsappNumber: "+92 300 1234567", features: ["Custom Domain"],
    }, adminToken);
    const ep = ent.json?.data?.plan;
    planIds.push(ep?.id);
    check("plan stores WhatsApp, short line, custom price and trial switch", ent.status === 201 && ep?.whatsappNumber === "+92 300 1234567" && ep?.tagline === "Unlimited users & locations" && ep?.isCustomPrice === true && ep?.showTrial === false, ep);
    const entUpd = await call("PUT", `/plans/${ep?.id}`, { whatsappNumber: "", showTrial: true }, adminToken);
    check("WhatsApp can be cleared and trial switched on", entUpd.json?.data?.plan?.whatsappNumber === null && entUpd.json?.data?.plan?.showTrial === true, entUpd.json?.data?.plan);

    const tEmail = `trial-${stamp}@example.test`;
    const tReg = await call("POST", "/auth/register", { name: "Trial Owner", email: tEmail, phone: `0344${String(stamp).slice(-7)}`, password: "TrialPass123" });
    trialUserId = tReg.json?.data?.user?.id;
    check("sign-up does NOT start the trial yet", tReg.status === 201 && tReg.json?.data?.user?.trialEndsAt === null && tReg.json?.data?.user?.trialStatus === "NOT_STARTED", tReg.json?.data?.user);
    const tLogin = await call("POST", "/auth/login", { email: tEmail, password: "TrialPass123" });
    const tu = tLogin.json?.data?.user;
    check("FIRST sign-in starts the trial", tu?.trialStatus === "ACTIVE" && !!tu?.trialStartedAt && !!tu?.trialEndsAt, tu);
    const lenDays = (new Date(tu.trialEndsAt).getTime() - new Date(tu.trialStartedAt).getTime()) / 86400000;
    check("trial lasts exactly 7 days", Math.abs(lenDays - 7) < 0.001, lenDays);
    check("day 1 shows 7 days left", tu?.trialDaysLeft === 7, tu?.trialDaysLeft);
    check("trial is not restricted while active", tu?.accessRestricted === false && tu?.isLifetimeAccess === false, tu);
    await new Promise((r) => setTimeout(r, 1500)); // emails are sent in the background
    const mailed = async (tpl: string) => prisma.auditLog.count({ where: { userId: trialUserId, action: "EMAIL_SENT", details: { path: ["template"], equals: tpl } } });
    check("new-owner alert email sent to the Super Admin at sign-up", (await mailed("ADMIN_NEW_SIGNUP")) === 1);
    check("welcome / trial-started email sent at first sign-in", (await mailed("TRIAL_WELCOME")) === 1);
    const tLogin2 = await call("POST", "/auth/login", { email: tEmail, password: "TrialPass123" });
    const tu2 = tLogin2.json?.data?.user;
    check("signing in again does NOT restart the trial", tu2?.trialStartedAt === tu.trialStartedAt && tu2?.trialEndsAt === tu.trialEndsAt, { a: tu, b: tu2 });
    await new Promise((r) => setTimeout(r, 800));
    check("trial-started email is not sent twice", (await mailed("TRIAL_WELCOME")) === 1);
    const tMe = await call("GET", "/auth/me", undefined, tLogin2.json?.data?.token);
    check("/auth/me returns the same trial dates (no timezone shift)", tMe.json?.data?.user?.trialEndsAt === tu.trialEndsAt, tMe.json?.data?.user);
    const meDays = (new Date(tMe.json?.data?.user?.trialEndsAt).getTime() - Date.now()) / 86400000;
    check("~7 days remain right after the first sign-in", meDays > 6.9 && meDays <= 7.01, { meDays });
    const adminCreated = await call("POST", "/owners", { name: "Admin Made", email: `adminmade-${stamp}@example.test`, phone: `0333${String(stamp).slice(-7)}`, password: "AdminMade123" }, adminToken);
    adminMadeId = adminCreated.json?.data?.owner?.id;
    check("super admin can create an owner", adminCreated.status === 201, adminCreated);

    console.log("\n[14] Expired trial = read-only; Super Admin Lifetime Access");
    const trialTok: string = tLogin2.json?.data?.token;
    const tHall = await prisma.hall.create({
      data: { ownerId: trialUserId!, name: "Trial Hall", city: "X", area: "Y", address: "Z", capacity: 50, priceWeekday: 1, priceWeekend: 1 },
    });
    const liveBody = { hallId: tHall.id, customerName: "Live Customer", customerPhone: "03001110000", eventDate: "2032-02-02", totalAmount: 50000, advanceAmount: 5000, status: "CONFIRMED", session: "DAY" };
    const liveRes = await call("POST", "/bookings", liveBody, trialTok);
    const bkId = liveRes.json?.data?.booking?.id;
    check("while the trial is active the owner can create bookings -> 201", liveRes.status === 201 && !!bkId, liveRes);
    const stRes = await call("POST", "/staff", { name: "Trial Staff", email: `tstaff-${stamp}@example.test`, password: "StaffPass123", permissions: ["MANAGE_BOOKINGS", "DASHBOARD_ACCESS", "MANAGE_PAYMENTS"] }, trialTok);
    check("owner can add staff while the trial is active -> 201", stRes.status === 201, stRes);
    const staffTok: string = (await call("POST", "/auth/login", { email: `tstaff-${stamp}@example.test`, password: "StaffPass123" })).json?.data?.token;
    check("staff can create a booking while the trial is active", (await call("POST", "/bookings", { ...liveBody, eventDate: "2032-02-03", customerName: "Staff Made" }, staffTok)).status === 201);
    const bkBefore = await prisma.booking.count({ where: { hall: { ownerId: trialUserId! } } });

    // ---- the trial runs out
    await prisma.$executeRaw`UPDATE "users" SET "trialEndsAt" = ((NOW() AT TIME ZONE 'UTC') - INTERVAL '1 minute') WHERE id = ${trialUserId}`;
    const expMe = (await call("GET", "/auth/me", undefined, trialTok)).json?.data?.user;
    check("after 7 days the status is EXPIRED and the account is restricted", expMe?.trialStatus === "EXPIRED" && expMe?.accessRestricted === true && expMe?.trialDaysLeft === null, expMe);
    for (const path of ["/bookings", "/halls", "/customers", "/payments", "/reports/overview"]) {
      const r = await call("GET", path, undefined, trialTok);
      check(`expired owner can still VIEW ${path} -> 200`, r.status === 200, r);
    }
    const blockedCalls: [string, string, unknown][] = [
      ["POST", "/bookings", { ...liveBody, eventDate: "2032-03-03" }],
      ["PUT", `/bookings/${bkId}`, { customerName: "Changed" }],
      ["PATCH", `/bookings/${bkId}/cancel`, { reason: "test", confirmed: true }],
      ["DELETE", `/bookings/${bkId}`, undefined],
      ["POST", "/payments", { bookingId: bkId, amount: 100, paymentMethod: "CASH" }],
      ["POST", "/halls", { name: "New Hall" }],
      ["PUT", `/halls/${tHall.id}`, { name: "Renamed" }],
      ["POST", "/staff", { name: "More Staff", email: `more-${stamp}@example.test`, password: "StaffPass123", permissions: [] }],
      ["POST", "/bookings/block-date", { hallId: tHall.id, date: "2032-04-04", reason: "x" }],
    ];
    for (const [m, path, body] of blockedCalls) {
      const r = await call(m, path, body, trialTok);
      check(`expired owner cannot ${m} ${path.replace(bkId, ":id").replace(tHall.id, ":id")} -> 403 TRIAL_EXPIRED`, r.status === 403 && r.json?.code === "TRIAL_EXPIRED", r);
    }
    const stBlocked = await call("POST", "/bookings", { ...liveBody, eventDate: "2032-05-05" }, staffTok);
    check("the owner's staff are read-only too -> 403", stBlocked.status === 403 && stBlocked.json?.code === "TRIAL_EXPIRED", stBlocked);
    check("staff can still view -> 200", (await call("GET", "/bookings", undefined, staffTok)).status === 200);
    check("expired owner can still use /auth (profile) -> 200", (await call("PUT", "/auth/profile", { phone: "03005550000" }, trialTok)).status === 200);
    const bkAfter = await prisma.booking.count({ where: { hall: { ownerId: trialUserId! } } });
    check("NO data was deleted or changed (booking count unchanged)", bkAfter === bkBefore && bkAfter >= 2, { bkBefore, bkAfter });
    const reLogin = await call("POST", "/auth/login", { email: tEmail, password: "TrialPass123" });
    check("expired owner can still sign in", reLogin.status === 200 && reLogin.json?.data?.user?.accessRestricted === true, reLogin);
    check("signing in after expiry does NOT restart the trial", reLogin.json?.data?.user?.trialEndsAt !== null && reLogin.json?.data?.user?.trialStatus === "EXPIRED", reLogin.json?.data?.user);
    check("super admin is never restricted", (await call("GET", "/owners/summary", undefined, adminToken)).status === 200);

    // ---- Super Admin lifetime access
    check("an owner cannot grant lifetime access -> 403", (await call("PATCH", `/owners/${trialUserId}/lifetime-access`, { enabled: true }, ownerTok)).status === 403);
    check("anonymous cannot grant lifetime access -> 401", (await call("PATCH", `/owners/${trialUserId}/lifetime-access`, { enabled: true })).status === 401);
    check("missing ON/OFF value -> 400", (await call("PATCH", `/owners/${trialUserId}/lifetime-access`, {}, adminToken)).status === 400);
    check("unknown owner -> 404", (await call("PATCH", `/owners/00000000-0000-0000-0000-000000000000/lifetime-access`, { enabled: true }, adminToken)).status === 404);
    const lifeOn = await call("PATCH", `/owners/${trialUserId}/lifetime-access`, { enabled: true, notes: "JazzCash TXN 123456" }, adminToken);
    const ow = lifeOn.json?.data?.owner;
    check("super admin turns Lifetime Access ON -> 200", lifeOn.status === 200 && ow?.isLifetimeAccess === true && ow?.subscriptionStatus === "ACTIVATED", lifeOn);
    check("grant records who, when and the payment reference", ow?.lifetimeGrantedBy === admin.id && !!ow?.lifetimeGrantedAt && ow?.lifetimeNotes === "JazzCash TXN 123456", ow);
    const restored = await call("POST", "/bookings", { ...liveBody, eventDate: "2032-06-06", customerName: "After Payment" }, trialTok);
    check("access is restored IMMEDIATELY (same session) -> booking created", restored.status === 201, restored);
    check("staff regain full access immediately", (await call("POST", "/bookings", { ...liveBody, eventDate: "2032-06-07", customerName: "Staff After" }, staffTok)).status === 201);
    check("owner can edit again -> 200", (await call("PUT", `/bookings/${bkId}`, { customerName: "Edited After Payment" }, trialTok)).status === 200);
    // ---- Edit booking: switch between Confirmed and Hold
    const toHold = await call("PUT", `/bookings/${bkId}`, { status: "HOLD" }, trialTok);
    check("Edit: Confirmed -> Hold -> 200 and status is HOLD", toHold.status === 200 && toHold.json?.data?.booking?.status === "HOLD", toHold);
    check("a hold has no expiry timer", (await prisma.booking.findUnique({ where: { id: bkId }, select: { holdExpiresAt: true } }))?.holdExpiresAt === null);
    const heldDup = await call("POST", "/bookings", { ...liveBody, customerName: "Other" }, trialTok);
    check("a held date stays locked for other bookings -> 409", heldDup.status === 409, heldDup);
    const toConf = await call("PUT", `/bookings/${bkId}`, { status: "CONFIRMED" }, trialTok);
    check("Edit: Hold -> Confirmed -> 200 and status is CONFIRMED", toConf.status === 200 && toConf.json?.data?.booking?.status === "CONFIRMED", toConf);
    const statusHist = await prisma.bookingHistory.findMany({ where: { bookingId: bkId, action: "BOOKING_EDITED" }, orderBy: { createdAt: "desc" }, take: 1 });
    check("status change is recorded in the booking history", statusHist[0]?.fromStatus === "HOLD" && statusHist[0]?.toStatus === "CONFIRMED", statusHist[0]);
    check("an invalid status is rejected -> 400", (await call("PUT", `/bookings/${bkId}`, { status: "EXPIRED" }, trialTok)).status === 400);
    const sameStatus = await call("PUT", `/bookings/${bkId}`, { status: "CONFIRMED" }, trialTok);
    check("sending the same status changes nothing -> 200", sameStatus.status === 200 && sameStatus.json?.data?.booking?.status === "CONFIRMED", sameStatus);
    const lme = (await call("GET", "/auth/me", undefined, trialTok)).json?.data?.user;
    check("owner sees lifetime access, no restriction", lme?.isLifetimeAccess === true && lme?.accessRestricted === false, lme);
    check("original trial dates are preserved", lme?.trialStartedAt === tu.trialStartedAt && lme?.trialEndsAt === expMe?.trialEndsAt, { lme, expMe });
    const lrow = ((await call("GET", `/owners?search=${encodeURIComponent(tEmail)}`, undefined, adminToken)).json?.data?.owners || [])[0];
    check("owner list shows hall, trial, subscription and lifetime state", lrow?.hallName === "Trial Hall" && lrow?.trialStatus === "EXPIRED" && lrow?.trialDurationDays === 7 && lrow?.subscriptionStatus === "ACTIVATED" && lrow?.isLifetimeAccess === true, lrow);
    const reLogin2 = await call("POST", "/auth/login", { email: tEmail, password: "TrialPass123" });
    check("signing in with lifetime access never restarts the trial", reLogin2.json?.data?.user?.trialStartedAt === tu.trialStartedAt, reLogin2.json?.data?.user);

    const lifeOff = await call("PATCH", `/owners/${trialUserId}/lifetime-access`, { enabled: false }, adminToken);
    check("super admin turns Lifetime Access OFF -> 200", lifeOff.status === 200 && lifeOff.json?.data?.owner?.isLifetimeAccess === false && lifeOff.json?.data?.owner?.subscriptionStatus === "NOT_ACTIVATED", lifeOff);
    const offBlocked = await call("POST", "/bookings", { ...liveBody, eventDate: "2032-07-07" }, trialTok);
    check("with it OFF and the trial expired the owner is read-only again", offBlocked.status === 403 && offBlocked.json?.code === "TRIAL_EXPIRED", offBlocked);
    check("all data still intact after the toggle", (await prisma.booking.count({ where: { hall: { ownerId: trialUserId! } } })) >= bkAfter);
    await call("PATCH", `/owners/${trialUserId}/lifetime-access`, { enabled: true, notes: "re-enabled" }, adminToken);
    check("turning it ON again restores access once more", (await call("POST", "/bookings", { ...liveBody, eventDate: "2032-08-08", customerName: "Again" }, trialTok)).status === 201);

    // a lifetime owner who never used the trial is never restricted and no trial starts
    await call("PATCH", `/owners/${adminMadeId}/lifetime-access`, { enabled: true, notes: "paid upfront" }, adminToken);
    const amLogin = await call("POST", "/auth/login", { email: `adminmade-${stamp}@example.test`, password: "AdminMade123" });
    check("lifetime owner's first sign-in does not start a trial", amLogin.json?.data?.user?.trialStatus === "NOT_STARTED" && amLogin.json?.data?.user?.accessRestricted === false && amLogin.json?.data?.user?.trialEndsAt === null, amLogin.json?.data?.user);
  } finally {
    console.log("\n[cleanup] removing throwaway users");
    const ids = [admin.id, ownerId, policyUserId, binOwnerId, trialUserId, adminMadeId].filter(Boolean) as string[];
    await prisma.auditLog.deleteMany({
      where: { OR: [{ userId: { in: ids } }, { details: { path: ["ownerId"], equals: ownerId ?? "" } }] },
    });
    await prisma.$executeRaw`DELETE FROM "owner_payments" WHERE "ownerId" = ANY(${ids}::text[])`;
    await prisma.booking.deleteMany({ where: { hall: { ownerId: { in: ids } } } });
    await prisma.customer.deleteMany({ where: { ownerId: { in: ids } } });
    await prisma.hall.deleteMany({ where: { ownerId: { in: ids } } });
    if (planIds.length) await prisma.$executeRaw`DELETE FROM "subscription_plans" WHERE "id" = ANY(${planIds.filter(Boolean)}::text[])`;
    await prisma.refreshToken.deleteMany({ where: { userId: { in: ids } } });
    await prisma.user.deleteMany({ where: { id: { in: ids } } });
    await prisma.$disconnect();
  }

  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}

main().catch(async (e) => {
  console.error(e);
  await prisma.$disconnect();
  process.exit(1);
});
