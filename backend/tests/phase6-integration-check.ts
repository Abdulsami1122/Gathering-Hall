import assert from "node:assert/strict";
import {
  getKarachiDateString,
  getKarachiYearMonth,
  isValidDateString,
  karachiEndOfDay,
  karachiStartOfDay,
  parseKarachiPaymentDate,
} from "../src/utils/karachiDate.js";
import { computeAccountStatus, computeBookingFinancials } from "../src/utils/financials.js";
import { cancelBookingSchema, updateBookingSchema } from "../src/validators/booking.validator.js";
import { createRefundSchema, waiveRemainingSchema } from "../src/validators/payment.validator.js";
import bookingRoutes from "../src/routes/booking.routes.js";
import paymentRoutes from "../src/routes/payment.routes.js";
import reportRoutes from "../src/routes/report.routes.js";

function runTests() {
  let passed = 0;
  const check = (name: string, fn: () => void) => {
    fn();
    passed += 1;
    console.log(`PASS [${passed}]: ${name}`);
  };

  // 1-2. Three separate dates & Payment Date vs Event Date in Asia/Karachi
  check("Scenario 1 & 2: Booking/Payment on 1 Dec for 31 Dec event keep separate Karachi dates", () => {
    const paymentInstant = parseKarachiPaymentDate("2026-12-01");
    assert.equal(getKarachiDateString(paymentInstant), "2026-12-01");
    assert.equal(getKarachiYearMonth(paymentInstant), "2026-12");
    assert.equal(isValidDateString("2026-12-31"), true);
    assert.notEqual(getKarachiDateString(paymentInstant), "2026-12-31");
  });

  // 3-6. Midnight Asia/Karachi boundaries
  check("Scenario 6: Midnight rollover in Asia/Karachi (+05:00)", () => {
    const beforeMidnight = new Date("2026-12-01T18:59:59.000Z"); // 23:59:59 PKT
    const atMidnight = new Date("2026-12-01T19:00:00.000Z"); // 00:00:00 PKT Dec 2
    assert.equal(getKarachiDateString(beforeMidnight), "2026-12-01");
    assert.equal(getKarachiDateString(atMidnight), "2026-12-02");
    assert.equal(karachiStartOfDay("2026-12-02")?.toISOString(), "2026-12-01T19:00:00.000Z");
    assert.equal(karachiEndOfDay("2026-12-02")?.toISOString(), "2026-12-02T18:59:59.999Z");
    assert.equal(isValidDateString("2026-02-30"), false);
  });

  // 7-10. Edit Booking validation & statuses
  check("Scenario 7-10: Update Booking schema & unpaid/partial/fully paid calculations", () => {
    const unpaid = computeBookingFinancials({ totalAmount: 200000, advanceAmount: 0, status: "HOLD" });
    assert.equal(unpaid.paymentStatus, "Unpaid");
    assert.equal(unpaid.remainingBalance, 200000);

    const partial = computeBookingFinancials({
      totalAmount: 200000,
      payments: [{ amount: 80000, status: "COMPLETED" }],
      status: "CONFIRMED",
    });
    assert.equal(partial.paymentStatus, "Partially Paid");
    assert.equal(partial.remainingBalance, 120000);

    const fullPaid = computeBookingFinancials({
      totalAmount: 200000,
      payments: [{ amount: 200000, status: "COMPLETED" }],
      status: "CONFIRMED",
    });
    assert.equal(fullPaid.paymentStatus, "Fully Paid");
    assert.equal(fullPaid.remainingBalance, 0);

    const validEdit = updateBookingSchema.safeParse({
      eventDate: "2027-01-15",
      session: "NIGHT",
      totalAmount: 220000,
      customerName: "Faraz Khan",
      customerPhone: "03001234567",
      confirmFinancialChange: true,
      confirmFullyPaidEdit: true,
    });
    assert.equal(validEdit.success, true);

    const invalidDateEdit = updateBookingSchema.safeParse({ eventDate: "15-01-2027" });
    assert.equal(invalidDateEdit.success, false);
  });

  // 11-14. Refunds: Partial, Full, Multiple, Pending, No Refund & over-refund checks
  check("Scenario 11-14: Refund statuses, retained amount, multiple & pending refunds", () => {
    const partial = computeBookingFinancials({
      totalAmount: 100000,
      payments: [{ amount: 50000, status: "COMPLETED" }],
      refunds: [{ amount: 30000, status: "COMPLETED" }],
      status: "CANCELLED",
    });
    assert.equal(partial.totalPaid, 50000);
    assert.equal(partial.totalRefunded, 30000);
    assert.equal(partial.netRetainedAmount, 20000);
    assert.equal(partial.refundableBalance, 20000);
    assert.equal(partial.refundStatus, "Partially Refunded");

    const multiFull = computeBookingFinancials({
      totalAmount: 100000,
      payments: [{ amount: 50000, status: "COMPLETED" }],
      refunds: [
        { amount: 30000, status: "COMPLETED" },
        { amount: 20000, status: "COMPLETED" },
      ],
      status: "CANCELLED",
    });
    assert.equal(multiFull.totalRefunded, 50000);
    assert.equal(multiFull.netRetainedAmount, 0);
    assert.equal(multiFull.refundableBalance, 0);
    assert.equal(multiFull.refundStatus, "Fully Refunded");

    const pending = computeBookingFinancials({
      totalAmount: 100000,
      payments: [{ amount: 50000, status: "COMPLETED" }],
      refunds: [{ amount: 15000, status: "PENDING" }],
      status: "CANCELLED",
    });
    assert.equal(pending.pendingRefundAmount, 15000);
    assert.equal(pending.refundableBalance, 35000);
    assert.equal(pending.netRetainedAmount, 50000);
    assert.equal(pending.refundStatus, "Pending Refund");

    const cancelledNoRefund = computeBookingFinancials({
      totalAmount: 100000,
      payments: [{ amount: 50000, status: "COMPLETED" }],
      refunds: [],
      status: "CANCELLED",
    });
    assert.equal(cancelledNoRefund.refundStatus, "No Refund");
    assert.equal(cancelledNoRefund.netRetainedAmount, 50000);
  });

  // 15. Waived + standard financial math & validator rules
  check("Scenario 15: Waived amount separated from cash received & Fully Settled status", () => {
    const settled = computeBookingFinancials({
      totalAmount: 200000,
      payments: [{ amount: 180000, status: "COMPLETED" }],
      waivedAmount: 20000,
      status: "CONFIRMED",
    });
    assert.equal(settled.totalBookingAmount, 200000);
    assert.equal(settled.totalPaid, 180000);
    assert.equal(settled.waivedAmount, 20000);
    assert.equal(settled.remainingBalance, 0);
    assert.equal(settled.netAgreedRevenue, 180000);
    assert.equal(settled.paymentStatus, "Fully Settled");

    const ledgerStatus = computeAccountStatus({
      totalBookingAmount: 200000,
      totalPaid: 180000,
      totalWaived: 20000,
      remainingBalance: 0,
    });
    assert.equal(ledgerStatus, "Fully Settled");

    assert.equal(
      cancelBookingSchema.safeParse({ reason: "Customer cancelled", confirmed: false }).success,
      false
    );
    assert.equal(
      cancelBookingSchema.safeParse({ reason: "Customer cancelled", confirmed: true }).success,
      true
    );
    assert.equal(
      createRefundSchema.safeParse({
        bookingId: "11111111-1111-4111-8111-111111111111",
        amount: 0,
        reason: "Test",
      }).success,
      false
    );
    assert.equal(
      waiveRemainingSchema.safeParse({
        bookingId: "11111111-1111-4111-8111-111111111111",
        reason: "",
      }).success,
      false
    );
  });

  // 16-18. Route verification across booking, payment & report modules
  check("Scenario 16-18: Booking, Payment, Refund & Report API routes registered", () => {
    const bRoutes = bookingRoutes.stack.filter((l: any) => l.route).map((l: any) => l.route.path);
    assert.ok(bRoutes.includes("/:id"));
    assert.ok(bRoutes.includes("/:id/cancel"));

    const pRoutes = paymentRoutes.stack.filter((l: any) => l.route).map((l: any) => l.route.path);
    assert.ok(pRoutes.includes("/refunds"));
    assert.ok(pRoutes.includes("/refunds/:refundId/complete"));
    assert.ok(pRoutes.includes("/waive"));

    const rRoutes = reportRoutes.stack.filter((l: any) => l.route).map((l: any) => l.route.path);
    assert.ok(rRoutes.includes("/overview"));
    assert.ok(rRoutes.includes("/halls"));
  });

  console.log(`\nALL_${passed}_PHASE_6_CHECKS_PASSED`);
}

runTests();
