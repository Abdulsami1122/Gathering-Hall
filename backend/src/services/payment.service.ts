import { prisma } from "../config/prisma.js";
import { BookingStatus, PaymentMethod, PaymentStatus } from "@prisma/client";
import { AuthPayload } from "../types/user.types.js";
import {
  karachiEndOfDay,
  karachiStartOfDay,
  parseKarachiPaymentDate,
} from "../utils/karachiDate.js";
import { getEffectiveOwnerId, isOwnerOrStaff } from "../utils/permissions.js";
import { refundService } from "./refund.service.js";

export class PaymentService {
  async addPayment(
    data: {
      bookingId: string;
      amount: number;
      method?: PaymentMethod;
      transactionReference?: string | null;
      notes?: string | null;
      paymentDate?: Date | string | null;
    },
    user: AuthPayload
  ) {
    if (data.amount <= 0) {
      throw new Error("Payment amount must be greater than zero.");
    }

    const booking = await prisma.booking.findUnique({
      where: { id: data.bookingId },
      include: {
        hall: true,
        payments: {
          where: { status: PaymentStatus.COMPLETED },
        },
      },
    });

    if (!booking) {
      throw new Error("Booking not found.");
    }

    // STRICT OWNERSHIP CHECK
    if (isOwnerOrStaff(user) && booking.hall.ownerId !== getEffectiveOwnerId(user)) {
      throw new Error("Access denied: You do not own the hall for this booking.");
    }

    // Calculate current completed payments & waived discounts
    const currentPaid = booking.payments.reduce((acc, p) => acc + Number(p.amount), 0);
    const currentWaived = Number(booking.waivedAmount || 0);
    const total = Number(booking.totalAmount);
    const newTotalPaid = currentPaid + data.amount;

    // Prevent overpayment (taking waived discount into account)
    const maxAllowed = Math.max(0, total - currentPaid - currentWaived);
    if (data.amount > maxAllowed) {
      throw new Error(
        `Overpayment not allowed: Remaining balance is ${maxAllowed}. You cannot pay ${data.amount}.`
      );
    }

    const newRemaining = Math.max(0, total - newTotalPaid - currentWaived);

    const parsedPaymentDate = parseKarachiPaymentDate(data.paymentDate);

    const payment = await prisma.$transaction(async (tx) => {
      const p = await tx.payment.create({
        data: {
          bookingId: data.bookingId,
          amount: data.amount,
          method: data.method || PaymentMethod.CASH,
          status: PaymentStatus.COMPLETED,
          transactionReference: data.transactionReference?.trim() || null,
          notes: data.notes?.trim() || null,
          paymentDate: parsedPaymentDate,
        },
      });

      // Update booking financial totals
      await tx.booking.update({
        where: { id: data.bookingId },
        data: {
          advanceAmount: newTotalPaid,
          remainingAmount: newRemaining,
        },
      });

      await tx.bookingHistory.create({
        data: {
          bookingId: data.bookingId,
          action: "PAYMENT_RECORDED",
          performedBy: user.userId,
          notes: `Payment of ${data.amount} via ${data.method || "CASH"} received by ${user.name}. New remaining balance: ${newRemaining}.`,
        },
      });

      return p;
    });

    await prisma.auditLog.create({
      data: {
        userId: user.userId,
        action: "PAYMENT_RECORDED",
        details: { paymentId: payment.id, bookingId: data.bookingId, amount: data.amount },
      },
    });

    return payment;
  }

  async getAllPayments(
    params: { bookingId?: string; startDate?: string; endDate?: string; page?: number; limit?: number },
    user: AuthPayload
  ) {
    const page = Math.max(params.page || 1, 1);
    const limit = Math.min(Math.max(params.limit || 20, 1), 100);
    const skip = (page - 1) * limit;

    const ownerId = getEffectiveOwnerId(user);
    const where: any = {};
    if (isOwnerOrStaff(user)) {
      where.booking = { hall: { ownerId }, isDeleted: false };
    } else {
      where.booking = { isDeleted: false };
    }
    if (params.bookingId) {
      where.bookingId = params.bookingId;
    }
    if (params.startDate || params.endDate) {
      const gteDate = params.startDate ? karachiStartOfDay(params.startDate) : undefined;
      const lteDate = params.endDate ? karachiEndOfDay(params.endDate) : undefined;
      where.paymentDate = {
        ...(gteDate ? { gte: gteDate } : {}),
        ...(lteDate ? { lte: lteDate } : {}),
      };
    }

    const waiverWhere: any = {
      isDeleted: false,
      waivedAmount: { gt: 0 },
      status: { in: [BookingStatus.CONFIRMED, BookingStatus.HOLD] },
    };
    if (isOwnerOrStaff(user)) {
      waiverWhere.hall = { ownerId };
    }
    if (params.bookingId) {
      waiverWhere.id = params.bookingId;
    }
    if (params.startDate || params.endDate) {
      const gteDate = params.startDate ? karachiStartOfDay(params.startDate) : undefined;
      const lteDate = params.endDate ? karachiEndOfDay(params.endDate) : undefined;
      waiverWhere.waivedAt = {
        ...(gteDate ? { gte: gteDate } : {}),
        ...(lteDate ? { lte: lteDate } : {}),
      };
    }

    const [total, rawPayments, completedAgg, waiverBookings, refundsRes] = await Promise.all([
      prisma.payment.count({ where }),
      prisma.payment.findMany({
        where,
        skip,
        take: limit,
        orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }],
        include: {
          booking: {
            select: {
              id: true,
              bookingNumber: true,
              customerName: true,
              customerPhone: true,
              eventDate: true,
              totalAmount: true,
              advanceAmount: true,
              waivedAmount: true,
              waiveReason: true,
              waivedAt: true,
              remainingAmount: true,
              status: true,
              notes: true,
              hall: { select: { id: true, name: true, city: true } },
            },
          },
        },
      }),
      prisma.payment.aggregate({
        where: { ...where, status: PaymentStatus.COMPLETED },
        _sum: { amount: true },
      }),
      prisma.booking.findMany({
        where: waiverWhere,
        orderBy: [{ waivedAt: "desc" }, { updatedAt: "desc" }],
        include: {
          hall: {
            select: {
              id: true,
              name: true,
              city: true,
              owner: { select: { id: true, name: true } },
            },
          },
        },
      }),
      refundService.getAllRefunds(
        {
          bookingId: params.bookingId,
          startDate: params.startDate,
          endDate: params.endDate,
        },
        user
      ),
    ]);

    const payments = rawPayments.map((p) => ({
      ...p,
      receiptNumber: `REC-${p.id.slice(0, 8).toUpperCase()}`,
      paymentMethod: p.method,
      reference: p.transactionReference,
    }));

    const waivers = waiverBookings.map((wb) => ({
      id: `waiver-${wb.id}`,
      bookingId: wb.id,
      bookingNumber: wb.bookingNumber,
      customerName: wb.customerName,
      customerPhone: wb.customerPhone,
      eventDate: wb.eventDate,
      hallName: wb.hall?.name || "Hall",
      ownerName: wb.hall?.owner?.name || "Hall Owner",
      amount: Number(wb.waivedAmount || 0),
      reason: wb.waiveReason || "Customer Discount",
      waivedAt: wb.waivedAt || wb.updatedAt,
      totalBookingAmount: Number(wb.totalAmount || 0),
      totalPaid: Number(wb.advanceAmount || 0),
      remainingAmount: Number(wb.remainingAmount || 0),
    }));

    const totalCashReceived = Number(completedAgg._sum.amount || 0);
    const totalWaivedAmount = waivers.reduce((acc, w) => acc + w.amount, 0);
    const totalRefundedCompleted = refundsRes.totals.totalRefundedCompleted;
    const totalRefundedPending = refundsRes.totals.totalRefundedPending;
    const netIncome = Math.max(0, totalCashReceived - totalRefundedCompleted);

    return {
      payments,
      waivers,
      refunds: refundsRes.refunds,
      totals: {
        totalCashReceived,
        totalWaivedAmount,
        totalRefundedCompleted,
        totalRefundedPending,
        netIncome,
        paymentsCount: total,
        waiversCount: waivers.length,
        refundsCount: refundsRes.totals.refundsCount,
      },
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async refundPayment(id: string, reason: string, user: AuthPayload) {
    const payment = await prisma.payment.findUnique({
      where: { id },
      include: {
        booking: { include: { hall: true } },
      },
    });

    if (!payment) {
      throw new Error("Payment record not found.");
    }

    if (isOwnerOrStaff(user) && payment.booking.hall.ownerId !== getEffectiveOwnerId(user)) {
      throw new Error("Access denied.");
    }

    if (payment.status === PaymentStatus.REFUNDED) {
      throw new Error("Payment has already been refunded.");
    }

    const refunded = await prisma.$transaction(async (tx) => {
      const updatedP = await tx.payment.update({
        where: { id },
        data: { status: PaymentStatus.REFUNDED, notes: `Refunded: ${reason}` },
      });

      // Recalculate booking remaining balance (preserving waived discount)
      const allActivePayments = await tx.payment.findMany({
        where: { bookingId: payment.bookingId, status: PaymentStatus.COMPLETED },
      });
      const totalPaid = allActivePayments.reduce((acc, p) => acc + Number(p.amount), 0);
      const currentWaived = Number(payment.booking.waivedAmount || 0);
      const total = Number(payment.booking.totalAmount);
      const remaining = Math.max(0, total - totalPaid - currentWaived);

      await tx.booking.update({
        where: { id: payment.bookingId },
        data: {
          advanceAmount: totalPaid,
          remainingAmount: remaining,
        },
      });

      await tx.bookingHistory.create({
        data: {
          bookingId: payment.bookingId,
          action: "PAYMENT_REFUNDED",
          performedBy: user.userId,
          notes: `Refunded payment of ${payment.amount}. Reason: ${reason}. Updated remaining: ${remaining}.`,
        },
      });

      return updatedP;
    });

    return refunded;
  }

  /**
   * Waive remaining balance (or part of it) with a reason (e.g., Customer Discount).
   * IMPORTANT: Waived amounts are stored separately in waivedAmount/waiveReason
   * and are NEVER counted as received payments (no Payment row created, advanceAmount unchanged).
   */
  async waiveRemainingBalance(
    data: { bookingId: string; amount?: number; reason: string },
    user: AuthPayload
  ) {
    const cleanReason = (data.reason || "").trim();
    if (!cleanReason) {
      throw new Error("A reason is required to waive the remaining balance (e.g., Customer Discount).");
    }

    const booking = await prisma.booking.findUnique({
      where: { id: data.bookingId },
      include: {
        hall: true,
        payments: {
          where: { status: PaymentStatus.COMPLETED },
        },
      },
    });

    if (!booking || booking.isDeleted) {
      throw new Error("Booking not found.");
    }

    if (isOwnerOrStaff(user) && booking.hall.ownerId !== getEffectiveOwnerId(user)) {
      throw new Error("Access denied: You do not own the hall for this booking.");
    }

    if (booking.status === BookingStatus.CANCELLED || booking.status === BookingStatus.BLOCKED) {
      throw new Error(`Cannot waive balance for a ${booking.status.toLowerCase()} booking.`);
    }

    const total = Number(booking.totalAmount);
    const totalPaid =
      booking.payments.length > 0
        ? booking.payments.reduce((acc, p) => acc + Number(p.amount), 0)
        : Number(booking.advanceAmount || 0);
    const currentWaived = Number(booking.waivedAmount || 0);
    const currentRemaining = Math.max(0, total - totalPaid - currentWaived);

    if (currentRemaining <= 0) {
      throw new Error("This booking has no remaining balance to waive. It is already fully settled.");
    }

    const waiveAmt = data.amount !== undefined ? Number(data.amount) : currentRemaining;
    if (isNaN(waiveAmt) || waiveAmt <= 0) {
      throw new Error("Waive amount must be greater than zero.");
    }
    if (waiveAmt > currentRemaining) {
      throw new Error(`Cannot waive PKR ${waiveAmt.toLocaleString()} because remaining balance is only PKR ${currentRemaining.toLocaleString()}.`);
    }

    const newWaivedTotal = currentWaived + waiveAmt;
    const newRemaining = Math.max(0, total - totalPaid - newWaivedTotal);
    const combinedReason = booking.waiveReason
      ? `${booking.waiveReason}; ${cleanReason}`
      : cleanReason;

    const updatedBooking = await prisma.$transaction(async (tx) => {
      const updated = await tx.booking.update({
        where: { id: booking.id },
        data: {
          waivedAmount: newWaivedTotal,
          waiveReason: combinedReason,
          waivedAt: new Date(),
          remainingAmount: newRemaining,
        },
        include: {
          hall: { select: { id: true, name: true, city: true } },
          payments: { orderBy: { createdAt: "desc" } },
        },
      });

      await tx.bookingHistory.create({
        data: {
          bookingId: booking.id,
          action: "BALANCE_WAIVED",
          performedBy: user.userId,
          notes: `Waived PKR ${waiveAmt.toLocaleString()} (${cleanReason}) by ${user.name}. Remaining balance is now PKR ${newRemaining.toLocaleString()}.`,
        },
      });

      return updated;
    });

    await prisma.auditLog.create({
      data: {
        userId: user.userId,
        action: "BOOKING_BALANCE_WAIVED",
        details: {
          bookingId: booking.id,
          bookingNumber: booking.bookingNumber,
          waivedAmount: waiveAmt,
          totalWaivedAmount: newWaivedTotal,
          reason: cleanReason,
          newRemaining,
        },
      },
    });

    return updatedBooking;
  }
}

export const paymentService = new PaymentService();
