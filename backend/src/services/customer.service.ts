import { prisma } from "../config/prisma.js";
import { Prisma, PaymentStatus } from "@prisma/client";
import { AuthPayload } from "../types/user.types.js";
import { computeAccountStatus, computeBookingFinancials } from "../utils/financials.js";
import { getEffectiveOwnerId, isOwnerOrStaff } from "../utils/permissions.js";
import { getEventTypeLabelsByBookingIds } from "../utils/eventTypes.js";
import { refundService } from "./refund.service.js";

export class CustomerService {
  async getAllCustomers(
    params: { search?: string; startDate?: string; endDate?: string; page?: number; limit?: number },
    user: AuthPayload
  ) {
    const page = Math.max(params.page || 1, 1);
    const limit = Math.min(Math.max(params.limit || 20, 1), 100);
    const skip = (page - 1) * limit;

    const bookingDateFilter: any = { isDeleted: false };
    if (params.startDate || params.endDate) {
      bookingDateFilter.eventDate = {
        ...(params.startDate ? { gte: params.startDate } : {}),
        ...(params.endDate ? { lte: params.endDate } : {}),
      };
    }

    const where: Prisma.CustomerWhereInput = {
      bookings: {
        some: bookingDateFilter,
      },
    };

    // STRICT RBAC: Hall Owner / Staff only access their own owner's customers
    if (isOwnerOrStaff(user)) {
      where.ownerId = getEffectiveOwnerId(user);
    }

    if (params.search) {
      const q = params.search.trim();
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { phone: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
      ];
    }

    const [total, customers] = await Promise.all([
      prisma.customer.count({ where }),
      prisma.customer.findMany({
        where,
        skip,
        take: limit,
        orderBy: { updatedAt: "desc" },
        include: {
          _count: {
            select: { bookings: { where: bookingDateFilter } },
          },
        },
      }),
    ]);

    // Aggregate ledger metrics for each customer
    const customersWithLedger = await Promise.all(
      customers.map(async (c) => {
        const bookings = await prisma.booking.findMany({
          where: { customerId: c.id, ...bookingDateFilter },
          select: {
            id: true,
            totalAmount: true,
            advanceAmount: true,
            waivedAmount: true,
            remainingAmount: true,
            status: true,
            payments: {
              where: { status: PaymentStatus.COMPLETED },
              select: { amount: true, status: true },
            },
          },
        });

        const refundsMap = await refundService.getRefundsByBookingIds(bookings.map((b) => b.id));

        let totalGrossAmount = 0;
        let totalWaived = 0;
        let totalNetAgreedAmount = 0;
        let totalAdvancePaid = 0;
        let totalRefunded = 0;
        let pendingRefundAmount = 0;
        let totalRemaining = 0;

        for (const b of bookings) {
          const fin = computeBookingFinancials({ ...b, refunds: refundsMap[b.id] || [] });
          // Preserved payments and refunds across all bookings (including cancelled)
          totalAdvancePaid += fin.totalPaid;
          totalRefunded += fin.totalRefunded;
          pendingRefundAmount += fin.pendingRefundAmount;

          if (b.status === "CONFIRMED" || b.status === "HOLD") {
            totalGrossAmount += fin.totalBookingAmount;
            totalWaived += fin.waivedAmount;
            totalNetAgreedAmount += fin.netAgreedRevenue;
            totalRemaining += fin.remainingBalance;
          }
        }

        const netRetainedAmount = Math.max(0, totalAdvancePaid - totalRefunded);
        const allCancelled = bookings.length > 0 && bookings.every((b) => b.status === "CANCELLED");
        const accountStatus = allCancelled
          ? totalRefunded >= totalAdvancePaid && totalAdvancePaid > 0
            ? "Fully Refunded"
            : totalRefunded > 0
            ? "Partially Refunded"
            : pendingRefundAmount > 0
            ? "Pending Refund"
            : "Cancelled"
          : computeAccountStatus({
              totalBookingAmount: totalGrossAmount,
              totalPaid: totalAdvancePaid,
              totalWaived,
              remainingBalance: totalRemaining,
            });

        return {
          id: c.id,
          name: c.name,
          phone: c.phone,
          email: c.email,
          address: c.address,
          totalBookingsCount: c._count.bookings,
          totalGrossAmount,
          totalWaived,
          totalBookingsAmount: totalGrossAmount,
          totalNetAgreedAmount,
          totalAdvancePaid,
          totalPaid: totalAdvancePaid,
          totalRefunded,
          pendingRefundAmount,
          netRetainedAmount,
          totalRemaining,
          accountStatus,
          createdAt: c.createdAt,
        };
      })
    );

    return {
      customers: customersWithLedger,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getCustomerById(id: string, user: AuthPayload, dateRange?: { startDate?: string; endDate?: string }) {
    const bookingWhere: any = { isDeleted: false };
    if (dateRange?.startDate || dateRange?.endDate) {
      bookingWhere.eventDate = {
        ...(dateRange.startDate ? { gte: dateRange.startDate } : {}),
        ...(dateRange.endDate ? { lte: dateRange.endDate } : {}),
      };
    }

    const customer = await prisma.customer.findUnique({
      where: { id },
      include: {
        bookings: {
          where: bookingWhere,
          orderBy: { eventDate: "desc" },
          include: {
            hall: {
              select: {
                id: true,
                name: true,
                city: true,
                owner: { select: { name: true } },
              },
            },
            payments: { orderBy: [{ paymentDate: "desc" }, { createdAt: "desc" }] },
          },
        },
      },
    });

    if (!customer) {
      throw new Error("Customer not found.");
    }

    // STRICT OWNERSHIP CHECK
    if (isOwnerOrStaff(user) && customer.ownerId !== getEffectiveOwnerId(user)) {
      throw new Error("Access denied: You do not have permission to view this customer.");
    }

    const [refundsMap, eventTypeLabelMap] = await Promise.all([
      refundService.getRefundsByBookingIds(customer.bookings.map((b) => b.id)),
      getEventTypeLabelsByBookingIds(customer.bookings.map((b) => b.id)),
    ]);

    // Calculate customer ledger totals (Total Booking, Total Paid, Total Waived, Total Refunded, Balance Due)
    let totalGrossBilled = 0;
    let totalWaived = 0;
    let totalNetAgreed = 0;
    let totalPaid = 0;
    let totalRefunded = 0;
    let pendingRefundAmount = 0;
    let totalRemaining = 0;
    const waivers: Array<{
      id: string;
      bookingId: string;
      bookingNumber: string;
      eventDate: string;
      hallName: string;
      ownerName: string;
      amount: number;
      reason: string;
      waivedAt: Date;
    }> = [];
    const allPayments: any[] = [];
    const allRefunds: any[] = [];

    const enrichedBookings = customer.bookings.map((b) => {
      const bookingRefunds = refundsMap[b.id] || [];
      const fin = computeBookingFinancials({ ...b, refunds: bookingRefunds });
      totalPaid += fin.totalPaid;
      totalRefunded += fin.totalRefunded;
      pendingRefundAmount += fin.pendingRefundAmount;

      for (const p of b.payments || []) {
        allPayments.push({
          ...p,
          bookingNumber: b.bookingNumber,
          hallName: b.hall?.name || "Hall",
          eventDate: b.eventDate,
        });
      }
      for (const rf of bookingRefunds) {
        allRefunds.push({
          ...rf,
          bookingNumber: b.bookingNumber,
          hallName: b.hall?.name || "Hall",
          eventDate: b.eventDate,
        });
      }

      if (b.status === "CONFIRMED" || b.status === "HOLD") {
        totalGrossBilled += fin.totalBookingAmount;
        totalWaived += fin.waivedAmount;
        totalNetAgreed += fin.netAgreedRevenue;
        totalRemaining += fin.remainingBalance;

        if (fin.waivedAmount > 0) {
          waivers.push({
            id: `waiver-${b.id}`,
            bookingId: b.id,
            bookingNumber: b.bookingNumber,
            eventDate: b.eventDate,
            hallName: b.hall?.name || "Hall",
            ownerName: b.hall?.owner?.name || "Hall Owner",
            amount: fin.waivedAmount,
            reason: b.waiveReason || "Customer Discount",
            waivedAt: b.waivedAt || b.updatedAt,
          });
        }
      }

      return {
        ...b,
        eventType: eventTypeLabelMap[b.id] || b.eventType,
        refunds: bookingRefunds,
        totalBookingAmount: fin.totalBookingAmount,
        totalPaid: fin.totalPaid,
        waivedAmount: fin.waivedAmount,
        totalRefunded: fin.totalRefunded,
        pendingRefundAmount: fin.pendingRefundAmount,
        netRetainedAmount: fin.netRetainedAmount,
        refundStatus: fin.refundStatus,
        remainingAmount: fin.remainingBalance,
        paymentStatus: fin.paymentStatus,
      };
    });

    const netRetainedAmount = Math.max(0, totalPaid - totalRefunded);
    const allCancelled =
      enrichedBookings.length > 0 && enrichedBookings.every((b) => b.status === "CANCELLED");
    const accountStatus = allCancelled
      ? totalRefunded >= totalPaid && totalPaid > 0
        ? "Fully Refunded"
        : totalRefunded > 0
        ? "Partially Refunded"
        : pendingRefundAmount > 0
        ? "Pending Refund"
        : "Cancelled"
      : computeAccountStatus({
          totalBookingAmount: totalGrossBilled,
          totalPaid,
          totalWaived,
          remainingBalance: totalRemaining,
        });

    return {
      customer: {
        id: customer.id,
        name: customer.name,
        phone: customer.phone,
        email: customer.email,
        address: customer.address,
        referenceName: customer.referenceName,
        referencePhone: customer.referencePhone,
        notes: customer.notes,
        createdAt: customer.createdAt,
      },
      ledger: {
        totalGrossBilled,
        totalWaived,
        totalBilled: totalGrossBilled,
        totalNetAgreed,
        totalPaid,
        totalRefunded,
        pendingRefundAmount,
        netRetainedAmount,
        totalRemaining,
        accountStatus,
        bookingsCount: enrichedBookings.length,
      },
      waivers,
      payments: allPayments,
      refunds: allRefunds,
      bookings: enrichedBookings,
    };
  }

  async getCustomerBookings(id: string, user: AuthPayload) {
    const customer = await this.getCustomerById(id, user);
    return customer.bookings;
  }

  async deleteCustomer(id: string, user: AuthPayload) {
    const customer = await prisma.customer.findUnique({ where: { id } });
    if (!customer) {
      throw new Error("Customer not found.");
    }
    if (isOwnerOrStaff(user) && customer.ownerId !== getEffectiveOwnerId(user)) {
      throw new Error("Access denied: You cannot delete another owner's customer.");
    }

    await prisma.$transaction(async (tx) => {
      const bookings = await tx.booking.findMany({
        where: { customerId: id },
        select: { id: true },
      });
      const bIds = bookings.map((b) => b.id);
      if (bIds.length > 0) {
        await tx.payment.deleteMany({ where: { bookingId: { in: bIds } } });
        await tx.bookingHistory.deleteMany({ where: { bookingId: { in: bIds } } });
        await tx.booking.deleteMany({ where: { id: { in: bIds } } });
      }
      await tx.customer.delete({ where: { id } });
    });

    return { message: "Customer and related records deleted successfully." };
  }

  async cleanupInactiveCustomers(user: AuthPayload) {
    const where: Prisma.CustomerWhereInput = {};
    if (isOwnerOrStaff(user)) {
      where.ownerId = getEffectiveOwnerId(user);
    }
    const customers = await prisma.customer.findMany({
      where,
      include: {
        bookings: { where: { isDeleted: false } },
      },
    });
    const orphanIds = customers.filter((c) => c.bookings.length === 0).map((c) => c.id);
    if (orphanIds.length > 0) {
      await prisma.booking.deleteMany({ where: { customerId: { in: orphanIds } } });
      await prisma.customer.deleteMany({ where: { id: { in: orphanIds } } });
    }
    return { count: orphanIds.length };
  }
}

export const customerService = new CustomerService();
