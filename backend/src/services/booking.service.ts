import { prisma } from "../config/prisma.js";
import { BookingStatus, PaymentMethod, PaymentStatus, Prisma, HallStatus } from "@prisma/client";
import { AuthPayload } from "../types/user.types.js";
import { computeBookingFinancials } from "../utils/financials.js";
import { refundService } from "./refund.service.js";
import {
  getKarachiDateString,
  isValidDateString,
  karachiEndOfDay,
  karachiStartOfDay,
} from "../utils/karachiDate.js";
import { getEffectiveOwnerId, isOwnerOrStaff } from "../utils/permissions.js";
import {
  getEventTypeLabelsByBookingIds,
  saveEventTypeLabel,
  toPrismaEventType,
} from "../utils/eventTypes.js";

export class BookingService {
  /**
   * Helper to generate a unique booking number: e.g. BK-20261120-XXXX
   */
  private generateBookingNumber(): string {
    const dateStr = getKarachiDateString().replace(/-/g, "");
    const randomHex = Math.floor(1000 + Math.random() * 9000).toString();
    return `BK-${dateStr}-${randomHex}`;
  }

  async createBooking(
    data: {
      hallId: string;
      customerName: string;
      customerPhone: string;
      customerEmail?: string | null;
      customerAddress?: string | null;
      eventDate: string; // "YYYY-MM-DD"
      eventType?: string;
      status?: "HOLD" | "CONFIRMED";
      totalAmount: number;
      advanceAmount?: number;
      session?: "DAY" | "NIGHT";
      notes?: string | null;
    },
    user: AuthPayload
  ) {
    const advance = Math.max(data.advanceAmount || 0, 0);
    const total = data.totalAmount;

    if (total <= 0) {
      throw new Error("Total amount must be greater than zero.");
    }
    if (advance > total) {
      throw new Error("Advance amount cannot exceed total amount.");
    }
    const remaining = total - advance;

    const bookingSession = data.session === "NIGHT" ? "NIGHT" : "DAY";
    let enrichedNotes = (data.notes || "").trim();
    if (!enrichedNotes.includes("[SESSION:")) {
      enrichedNotes = `[SESSION:${bookingSession}] ${enrichedNotes}`.trim();
    }

    // STRICT SINGLE HALL ENFORCEMENT: For Hall Owner / Staff, automatically resolve to owner's single hall
    let targetHallId = data.hallId;
    if (isOwnerOrStaff(user)) {
      const ownerHall = await prisma.hall.findFirst({
        where: { ownerId: getEffectiveOwnerId(user) },
      });
      if (ownerHall) {
        targetHallId = ownerHall.id;
      }
    }

    // Verify hall and ownership
    const hall = await prisma.hall.findUnique({
      where: { id: targetHallId },
      include: { owner: true },
    });
    if (!hall) {
      throw new Error("Hall not found.");
    }

    if (hall.status === HallStatus.SUSPENDED) {
      throw new Error("This wedding hall is currently disabled. Reservations cannot be created for a disabled hall.");
    }

    if (hall.status !== HallStatus.APPROVED) {
      throw new Error("This wedding hall is not active. Reservations can only be created for approved halls.");
    }

    if (isOwnerOrStaff(user) && hall.ownerId !== getEffectiveOwnerId(user)) {
      throw new Error("Access denied: You cannot create bookings for another owner's hall.");
    }

    // Determine target owner for customer ledger
    const ownerId = hall.ownerId;

    // A HOLD never expires on its own: the date stays reserved until the owner
    // confirms it or cancels it manually.
    const bookingStatus = data.status === "CONFIRMED" ? BookingStatus.CONFIRMED : BookingStatus.HOLD;

    // Fetch current global commission setting
    const commissionSetting = await prisma.commissionSetting.findFirst();
    const commissionRate = commissionSetting ? Number(commissionSetting.rate) : 5.0;
    const commissionAmount = (total * commissionRate) / 100;

    // Run concurrency-safe transaction with Double-Booking Verification for this session
    const booking = await prisma.$transaction(async (tx) => {
      // 1. Check if date is blocked in BlockedDate for this session
      const blockedDate = await tx.blockedDate.findUnique({
        where: {
          hallId_date: {
            hallId: targetHallId,
            date: data.eventDate,
          },
        },
      });
      if (blockedDate) {
        const reason = blockedDate.reason || "";
        const isDayBlocked = reason.includes("[SESSION:DAY]") || reason.includes("[SESSION:BOTH]") || !reason.includes("[SESSION:");
        const isNightBlocked = reason.includes("[SESSION:NIGHT]") || reason.includes("[SESSION:BOTH]") || !reason.includes("[SESSION:");
        if ((bookingSession === "DAY" && isDayBlocked) || (bookingSession === "NIGHT" && isNightBlocked)) {
          throw new Error(`Already Booked: The ${bookingSession} session is blocked on this date.`);
        }
      }

      // 2. Check for active bookings on this date for the SAME session
      const activeBookings = await tx.booking.findMany({
        where: {
          hallId: targetHallId,
          eventDate: data.eventDate,
          status: {
            in: [BookingStatus.HOLD, BookingStatus.CONFIRMED, BookingStatus.BLOCKED],
          },
        },
      });

      const sessionConflict = activeBookings.find((b) => {
        const bNotes = b.notes || "";
        const bSession = bNotes.includes("[SESSION:NIGHT]") ? "NIGHT" : "DAY";
        return bSession === bookingSession;
      });

      if (sessionConflict) {
        throw new Error(`Already Booked: The ${bookingSession} session is already reserved on this date.`);
      }

      // 3. Upsert Customer in the Hall Owner's customer ledger
      const phoneNorm = data.customerPhone.trim();
      let customer = await tx.customer.findUnique({
        where: {
          ownerId_phone: {
            ownerId,
            phone: phoneNorm,
          },
        },
      });

      if (!customer) {
        customer = await tx.customer.create({
          data: {
            ownerId,
            name: data.customerName.trim(),
            phone: phoneNorm,
            email: data.customerEmail?.trim() || null,
            address: data.customerAddress?.trim() || null,
          },
        });
      } else {
        // Update customer address/email if provided
        customer = await tx.customer.update({
          where: { id: customer.id },
          data: {
            name: data.customerName.trim(),
            email: data.customerEmail?.trim() || customer.email,
            address: data.customerAddress?.trim() || customer.address,
          },
        });
      }

      // 4. Create Booking
      const bookingNumber = this.generateBookingNumber();
      const requestedEventType = data.eventType || "BARAT";
      const newBooking = await tx.booking.create({
        data: {
          bookingNumber,
          hallId: targetHallId,
          customerId: customer.id,
          customerName: customer.name,
          customerPhone: customer.phone,
          eventDate: data.eventDate,
          eventType: toPrismaEventType(requestedEventType),
          status: bookingStatus,
          totalAmount: total,
          advanceAmount: advance,
          remainingAmount: remaining,
          holdExpiresAt: null,
          commissionRate,
          commissionAmount,
          notes: enrichedNotes || null,
        },
        include: {
          hall: { select: { id: true, name: true, city: true } },
          customer: true,
        },
      });

      // 5. If advance amount paid, record initial payment
      if (advance > 0) {
        await tx.payment.create({
          data: {
            bookingId: newBooking.id,
            amount: advance,
            method: PaymentMethod.CASH,
            status: PaymentStatus.COMPLETED,
            notes: "Initial advance payment",
          },
        });
      }

      // 6. Record in Booking History
      await tx.bookingHistory.create({
        data: {
          bookingId: newBooking.id,
          action: "BOOKING_CREATED",
          toStatus: bookingStatus,
          performedBy: user.userId,
          notes: `Booking created as ${bookingStatus}. Total: ${total}, Advance: ${advance}.`,
        },
      });

      return newBooking;
    });

    await saveEventTypeLabel(booking.id, data.eventType || "BARAT");

    await prisma.auditLog.create({
      data: {
        userId: user.userId,
        action: "BOOKING_CREATED",
        details: { bookingId: booking.id, bookingNumber: booking.bookingNumber, hallId: booking.hallId, date: booking.eventDate },
      },
    });

    const [refundsMap, cancelMetaMap, eventTypeLabelMap] = await Promise.all([
      refundService.getRefundsByBookingIds([booking.id]),
      refundService.getCancellationMetaByBookingIds([booking.id]),
      getEventTypeLabelsByBookingIds([booking.id]),
    ]);
    const refunds = refundsMap[booking.id] || [];
    const cancelMeta = cancelMetaMap[booking.id];

    const fin = computeBookingFinancials({ ...booking, refunds });
    return {
      ...booking,
      eventType: eventTypeLabelMap[booking.id] || booking.eventType,
      refunds,
      cancellationReason: cancelMeta?.cancellationReason || null,
      cancelledAt: cancelMeta?.cancelledAt || null,
      totalBookingAmount: fin.totalBookingAmount,
      totalPaid: fin.totalPaid,
      advanceAmount: fin.totalPaid,
      waivedAmount: fin.waivedAmount,
      remainingAmount: fin.remainingBalance,
      netAgreedRevenue: fin.netAgreedRevenue,
      totalRefunded: fin.totalRefunded,
      pendingRefundAmount: fin.pendingRefundAmount,
      netRetainedAmount: fin.netRetainedAmount,
      refundableBalance: fin.refundableBalance,
      refundStatus: fin.refundStatus,
      paymentStatus: fin.paymentStatus,
    };
  }

  async getAllBookings(
    params: {
      hallId?: string;
      ownerId?: string;
      status?: BookingStatus;
      search?: string;
      eventDate?: string;
      startDate?: string;
      endDate?: string;
      createdStartDate?: string;
      createdEndDate?: string;
      page?: number;
      limit?: number;
    },
    user: AuthPayload
  ) {
    const page = Math.max(params.page || 1, 1);
    const limit = Math.min(Math.max(params.limit || 20, 1), 100);
    const skip = (page - 1) * limit;

    const where: Prisma.BookingWhereInput = {
      isDeleted: false,
    };

    // STRICT RBAC: Hall Owner / Staff can ONLY see bookings for their own owner's halls!
    if (isOwnerOrStaff(user)) {
      where.hall = { ownerId: getEffectiveOwnerId(user) };
    } else {
      if (params.ownerId) {
        where.hall = { ownerId: params.ownerId };
      }
    }

    if (params.hallId) {
      where.hallId = params.hallId;
    }

    if (params.status) {
      where.status = params.status;
    }

    if (params.eventDate) {
      where.eventDate = params.eventDate;
    } else if (params.startDate || params.endDate) {
      where.eventDate = {
        ...(params.startDate ? { gte: params.startDate } : {}),
        ...(params.endDate ? { lte: params.endDate } : {}),
      };
    }

    if (params.createdStartDate || params.createdEndDate) {
      const gteCreated = params.createdStartDate ? karachiStartOfDay(params.createdStartDate) : undefined;
      const lteCreated = params.createdEndDate ? karachiEndOfDay(params.createdEndDate) : undefined;
      if (gteCreated || lteCreated) {
        where.createdAt = {
          ...(gteCreated ? { gte: gteCreated } : {}),
          ...(lteCreated ? { lte: lteCreated } : {}),
        };
      }
    }

    if (params.search) {
      const q = params.search.trim();
      where.OR = [
        { customerName: { contains: q, mode: "insensitive" } },
        { customerPhone: { contains: q, mode: "insensitive" } },
        { bookingNumber: { contains: q, mode: "insensitive" } },
        { eventDate: { contains: q, mode: "insensitive" } },
        { hall: { name: { contains: q, mode: "insensitive" } } },
        { customer: { name: { contains: q, mode: "insensitive" } } },
        { customer: { phone: { contains: q, mode: "insensitive" } } },
      ];
    }

    const buildBlockedWhere = (): Prisma.BlockedDateWhereInput => {
      const bw: Prisma.BlockedDateWhereInput = {};
      if (isOwnerOrStaff(user)) {
        bw.hall = { ownerId: getEffectiveOwnerId(user) };
      } else if (params.ownerId) {
        bw.hall = { ownerId: params.ownerId };
      }
      if (params.hallId && params.hallId !== "ALL") {
        bw.hallId = params.hallId;
      }
      if (params.eventDate) {
        bw.date = params.eventDate;
      } else if (params.startDate || params.endDate) {
        bw.date = {
          ...(params.startDate ? { gte: params.startDate } : {}),
          ...(params.endDate ? { lte: params.endDate } : {}),
        };
      }
      if (params.createdStartDate || params.createdEndDate) {
        const gteCreated = params.createdStartDate ? karachiStartOfDay(params.createdStartDate) : undefined;
        const lteCreated = params.createdEndDate ? karachiEndOfDay(params.createdEndDate) : undefined;
        if (gteCreated || lteCreated) {
          bw.createdAt = {
            ...(gteCreated ? { gte: gteCreated } : {}),
            ...(lteCreated ? { lte: lteCreated } : {}),
          };
        }
      }
      if (params.search) {
        const q = params.search.trim();
        bw.OR = [
          { reason: { contains: q, mode: "insensitive" } },
          { date: { contains: q, mode: "insensitive" } },
          { hall: { name: { contains: q, mode: "insensitive" } } },
        ];
      }
      return bw;
    };

    // If status is BLOCKED, query the blocked_dates table
    if ((params.status as string) === "BLOCKED") {
      const blockedWhere = buildBlockedWhere();

      const [totalBlocked, blockedDates] = await Promise.all([
        prisma.blockedDate.count({ where: blockedWhere }),
        prisma.blockedDate.findMany({
          where: blockedWhere,
          skip,
          take: limit,
          orderBy: { date: "desc" },
          include: {
            hall: {
              select: {
                id: true,
                name: true,
                city: true,
                ownerId: true,
                owner: { select: { id: true, name: true, phone: true } },
              },
            },
          },
        }),
      ]);

      const mappedBlockedBookings = blockedDates.map((bd) => {
        const r = bd.reason || "";
        const isDay = r.includes("[SESSION:DAY]");
        const isNight = r.includes("[SESSION:NIGHT]");
        const session: "DAY" | "NIGHT" | "BOTH" = isDay ? "DAY" : isNight ? "NIGHT" : "BOTH";
        const cleanReason = r.replace(/\[SESSION:[^\]]+\]/g, "").trim() || "Hall Maintenance / Blocked";

        return {
          id: bd.id,
          bookingNumber: `BLK-${bd.date.replace(/-/g, "")}-${bd.id.slice(0, 4).toUpperCase()}`,
          hallId: bd.hallId,
          hall: bd.hall,
          customerId: bd.blockedBy || "SYSTEM",
          customerName: cleanReason,
          customerPhone: "Blocked Session",
          eventDate: bd.date,
          eventType: "OTHER",
          status: "BLOCKED",
          totalAmount: 0,
          advanceAmount: 0,
          remainingAmount: 0,
          commissionRate: 0,
          commissionAmount: 0,
          session,
          notes: bd.reason,
          createdAt: bd.createdAt,
          updatedAt: bd.createdAt,
          isBlockedDate: true,
          blockedDateId: bd.id,
          payments: [],
        };
      });

      return {
        bookings: mappedBlockedBookings as any,
        pagination: {
          total: totalBlocked,
          page,
          limit,
          totalPages: Math.ceil(totalBlocked / limit),
        },
      };
    }

    const [total, bookings] = await Promise.all([
      prisma.booking.count({ where }),
      prisma.booking.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        include: {
          hall: {
            select: {
              id: true,
              name: true,
              city: true,
              ownerId: true,
              owner: { select: { id: true, name: true, phone: true } },
            },
          },
          customer: true,
          payments: {
            orderBy: { createdAt: "desc" },
          },
          history: {
            orderBy: { createdAt: "desc" },
          },
        },
      }),
    ]);

    // Also include blocked dates when viewing ALL bookings
    if (!params.status || (params.status as string) === "ALL") {
      const blockedWhere = buildBlockedWhere();

      const blockedDates = await prisma.blockedDate.findMany({
        where: blockedWhere,
        take: limit,
        orderBy: { date: "desc" },
        include: {
          hall: {
            select: {
              id: true,
              name: true,
              city: true,
              ownerId: true,
              owner: { select: { id: true, name: true, phone: true } },
            },
          },
        },
      });

      const mappedBlocked = blockedDates.map((bd) => {
        const r = bd.reason || "";
        const isDay = r.includes("[SESSION:DAY]");
        const isNight = r.includes("[SESSION:NIGHT]");
        const session: "DAY" | "NIGHT" | "BOTH" = isDay ? "DAY" : isNight ? "NIGHT" : "BOTH";
        const cleanReason = r.replace(/\[SESSION:[^\]]+\]/g, "").trim() || "Hall Maintenance / Blocked";

        return {
          id: bd.id,
          bookingNumber: `BLK-${bd.date.replace(/-/g, "")}-${bd.id.slice(0, 4).toUpperCase()}`,
          hallId: bd.hallId,
          hall: bd.hall,
          customerId: bd.blockedBy || "SYSTEM",
          customerName: cleanReason,
          customerPhone: "Blocked Session",
          eventDate: bd.date,
          eventType: "OTHER",
          status: "BLOCKED",
          totalAmount: 0,
          advanceAmount: 0,
          remainingAmount: 0,
          commissionRate: 0,
          commissionAmount: 0,
          session,
          notes: bd.reason,
          createdAt: bd.createdAt,
          updatedAt: bd.createdAt,
          isBlockedDate: true,
          blockedDateId: bd.id,
          payments: [],
        };
      });

      const bookingIds = bookings.map((b) => b.id);
      const [refundsMap, cancelMetaMap, eventTypeLabelMap] = await Promise.all([
        refundService.getRefundsByBookingIds(bookingIds),
        refundService.getCancellationMetaByBookingIds(bookingIds),
        getEventTypeLabelsByBookingIds(bookingIds),
      ]);

      const enrichedBookings = bookings.map((b) => {
        const refunds = refundsMap[b.id] || [];
        const cancelMeta = cancelMetaMap[b.id];
        const fin = computeBookingFinancials({ ...b, refunds });
        return {
          ...b,
          eventType: eventTypeLabelMap[b.id] || b.eventType,
          refunds,
          cancellationReason: cancelMeta?.cancellationReason || null,
          cancelledAt: cancelMeta?.cancelledAt || null,
          totalBookingAmount: fin.totalBookingAmount,
          totalPaid: fin.totalPaid,
          advanceAmount: fin.totalPaid,
          waivedAmount: fin.waivedAmount,
          remainingAmount: fin.remainingBalance,
          netAgreedRevenue: fin.netAgreedRevenue,
          totalRefunded: fin.totalRefunded,
          pendingRefundAmount: fin.pendingRefundAmount,
          netRetainedAmount: fin.netRetainedAmount,
          refundableBalance: fin.refundableBalance,
          refundStatus: fin.refundStatus,
          paymentStatus: fin.paymentStatus,
        };
      });

      const combined = [...enrichedBookings, ...mappedBlocked].sort(
        (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
      );
      const totalCombined = total + blockedDates.length;

      return {
        bookings: combined.slice(0, limit) as any,
        pagination: {
          total: totalCombined,
          page,
          limit,
          totalPages: Math.ceil(totalCombined / limit),
        },
      };
    }

    const bookingIds = bookings.map((b) => b.id);
    const [refundsMap, cancelMetaMap] = await Promise.all([
      refundService.getRefundsByBookingIds(bookingIds),
      refundService.getCancellationMetaByBookingIds(bookingIds),
    ]);

    const enrichedBookings = bookings.map((b) => {
      const refunds = refundsMap[b.id] || [];
      const cancelMeta = cancelMetaMap[b.id];
      const fin = computeBookingFinancials({ ...b, refunds });
      return {
        ...b,
        refunds,
        cancellationReason: cancelMeta?.cancellationReason || null,
        cancelledAt: cancelMeta?.cancelledAt || null,
        totalBookingAmount: fin.totalBookingAmount,
        totalPaid: fin.totalPaid,
        advanceAmount: fin.totalPaid,
        waivedAmount: fin.waivedAmount,
        remainingAmount: fin.remainingBalance,
        netAgreedRevenue: fin.netAgreedRevenue,
        totalRefunded: fin.totalRefunded,
        pendingRefundAmount: fin.pendingRefundAmount,
        netRetainedAmount: fin.netRetainedAmount,
        refundableBalance: fin.refundableBalance,
        refundStatus: fin.refundStatus,
        paymentStatus: fin.paymentStatus,
      };
    });

    return {
      bookings: enrichedBookings,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getBookingById(id: string, user: AuthPayload) {
    const booking = await prisma.booking.findUnique({
      where: { id },
      include: {
        hall: {
          include: {
            owner: { select: { id: true, name: true, email: true, phone: true } },
          },
        },
        customer: true,
        payments: {
          orderBy: { createdAt: "desc" },
        },
        history: {
          orderBy: { createdAt: "desc" },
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

    const [refundsMap, cancelMetaMap, eventTypeLabelMap] = await Promise.all([
      refundService.getRefundsByBookingIds([booking.id]),
      refundService.getCancellationMetaByBookingIds([booking.id]),
      getEventTypeLabelsByBookingIds([booking.id]),
    ]);
    const refunds = refundsMap[booking.id] || [];
    const cancelMeta = cancelMetaMap[booking.id];

    const fin = computeBookingFinancials({ ...booking, refunds });
    return {
      ...booking,
      eventType: eventTypeLabelMap[booking.id] || booking.eventType,
      refunds,
      cancellationReason: cancelMeta?.cancellationReason || null,
      cancelledAt: cancelMeta?.cancelledAt || null,
      totalBookingAmount: fin.totalBookingAmount,
      totalPaid: fin.totalPaid,
      advanceAmount: fin.totalPaid,
      waivedAmount: fin.waivedAmount,
      remainingAmount: fin.remainingBalance,
      netAgreedRevenue: fin.netAgreedRevenue,
      totalRefunded: fin.totalRefunded,
      pendingRefundAmount: fin.pendingRefundAmount,
      netRetainedAmount: fin.netRetainedAmount,
      refundableBalance: fin.refundableBalance,
      refundStatus: fin.refundStatus,
      paymentStatus: fin.paymentStatus,
    };
  }

  async updateBooking(
    id: string,
    data: {
      eventDate?: string;
      session?: "DAY" | "NIGHT";
      eventType?: string;
      totalAmount?: number;
      customerName?: string;
      customerPhone?: string;
      customerEmail?: string | null;
      customerAddress?: string | null;
      notes?: string | null;
      status?: "HOLD" | "CONFIRMED";
      confirmFinancialChange?: boolean;
      confirmFullyPaidEdit?: boolean;
    },
    user: AuthPayload
  ) {
    const existing = await prisma.booking.findUnique({
      where: { id },
      include: {
        hall: true,
        customer: true,
        payments: { where: { status: PaymentStatus.COMPLETED } },
      },
    });

    if (!existing || existing.isDeleted) {
      throw new Error("Booking not found.");
    }

    if (isOwnerOrStaff(user) && existing.hall.ownerId !== getEffectiveOwnerId(user)) {
      throw new Error("Access denied: You do not own the hall for this booking.");
    }

    if (existing.status === BookingStatus.CANCELLED || existing.status === BookingStatus.BLOCKED) {
      throw new Error(`Cannot edit a ${existing.status.toLowerCase()} booking.`);
    }

    const fin = computeBookingFinancials(existing);
    const oldTotal = fin.totalBookingAmount;
    const actualPaid = fin.totalPaid;
    const currentWaived = fin.waivedAmount;
    const isFullyPaidOrSettled = fin.remainingBalance <= 0 && oldTotal > 0;

    if (isFullyPaidOrSettled && !data.confirmFullyPaidEdit) {
      throw new Error(
        "This booking is already fully paid/settled. Please confirm editing a fully paid booking."
      );
    }

    const newTotal = data.totalAmount !== undefined ? Number(data.totalAmount) : oldTotal;
    if (!Number.isFinite(newTotal) || newTotal <= 0) {
      throw new Error("Booking total amount must be greater than zero.");
    }

    const financialChanged = newTotal !== oldTotal;
    if (financialChanged && !data.confirmFinancialChange) {
      throw new Error("Confirmation is required before saving financial changes.");
    }

    const minAllowedTotal = actualPaid + currentWaived;
    if (newTotal < minAllowedTotal) {
      throw new Error(
        `Booking amount cannot be less than already received payments + waived discount (PKR ${minAllowedTotal.toLocaleString()}).`
      );
    }

    const oldSession: "DAY" | "NIGHT" = existing.notes?.includes("[SESSION:NIGHT]") ? "NIGHT" : "DAY";
    const targetSession: "DAY" | "NIGHT" = data.session || oldSession;
    const targetDate = data.eventDate || existing.eventDate;

    if (!isValidDateString(targetDate)) {
      throw new Error("Invalid event date. Must be a valid YYYY-MM-DD calendar date.");
    }

    // Check hall availability before changing Event Date or Session
    if (targetDate !== existing.eventDate || targetSession !== oldSession) {
      const sameDateBookings = await prisma.booking.findMany({
        where: {
          hallId: existing.hallId,
          eventDate: targetDate,
          id: { not: existing.id },
          isDeleted: false,
          status: { in: [BookingStatus.HOLD, BookingStatus.CONFIRMED] },
        },
        select: { id: true, bookingNumber: true, notes: true },
      });

      const conflict = sameDateBookings.find((b) => {
        const bSession = b.notes?.includes("[SESSION:NIGHT]") ? "NIGHT" : "DAY";
        return bSession === targetSession;
      });
      if (conflict) {
        throw new Error(
          `Hall is not available on ${targetDate} for the ${targetSession} session (already booked by ${conflict.bookingNumber}).`
        );
      }

      const blocked = await prisma.blockedDate.findUnique({
        where: { hallId_date: { hallId: existing.hallId, date: targetDate } },
      });
      if (blocked) {
        const r = blocked.reason || "";
        const isSessionBlocked =
          r.includes("[SESSION:BOTH]") ||
          r.includes(`[SESSION:${targetSession}]`) ||
          !r.includes("[SESSION:");
        if (isSessionBlocked) {
          throw new Error(
            `Date ${targetDate} (${targetSession} session) is currently blocked for maintenance.`
          );
        }
      }
    }

    const oldCleanNotes = (existing.notes || "").replace(/\[SESSION:[^\]]+\]\s*/g, "").trim();
    const nextCleanNotes =
      data.notes !== undefined
        ? (data.notes || "").replace(/\[SESSION:[^\]]+\]\s*/g, "").trim()
        : oldCleanNotes;
    const rebuiltNotes = `[SESSION:${targetSession}]${nextCleanNotes ? ` ${nextCleanNotes}` : ""}`;

    const nextCustomerName =
      data.customerName !== undefined ? data.customerName.trim() : existing.customerName;
    const nextCustomerPhone =
      data.customerPhone !== undefined ? data.customerPhone.trim() : existing.customerPhone;
    const nextCustomerEmail =
      data.customerEmail !== undefined
        ? data.customerEmail?.trim() || null
        : existing.customer?.email || null;
    const nextCustomerAddress =
      data.customerAddress !== undefined
        ? data.customerAddress?.trim() || null
        : existing.customer?.address || null;
    const existingLabelMap = await getEventTypeLabelsByBookingIds([id]);
    const oldEventType = existingLabelMap[id] || existing.eventType;
    const nextEventType = data.eventType || oldEventType;

    // HOLD and CONFIRMED both occupy the date, so switching needs no new availability check
    const nextStatus = data.status ?? (existing.status as "HOLD" | "CONFIRMED");

    // Build structured field-level edit audit trail
    const changes: Record<string, { old: unknown; new: unknown }> = {};
    if (nextStatus !== existing.status) {
      changes.status = { old: existing.status, new: nextStatus };
    }
    if (targetDate !== existing.eventDate) {
      changes.eventDate = { old: existing.eventDate, new: targetDate };
    }
    if (targetSession !== oldSession) {
      changes.session = { old: oldSession, new: targetSession };
    }
    if (nextEventType !== oldEventType) {
      changes.eventType = { old: oldEventType, new: nextEventType };
    }
    if (nextCustomerName !== existing.customerName) {
      changes.customerName = { old: existing.customerName, new: nextCustomerName };
    }
    if (nextCustomerPhone !== existing.customerPhone) {
      changes.customerPhone = { old: existing.customerPhone, new: nextCustomerPhone };
    }
    if (nextCustomerEmail !== (existing.customer?.email || null)) {
      changes.customerEmail = { old: existing.customer?.email || null, new: nextCustomerEmail };
    }
    if (nextCustomerAddress !== (existing.customer?.address || null)) {
      changes.customerAddress = {
        old: existing.customer?.address || null,
        new: nextCustomerAddress,
      };
    }
    if (newTotal !== oldTotal) {
      changes.totalAmount = { old: oldTotal, new: newTotal };
    }
    if (nextCleanNotes !== oldCleanNotes) {
      changes.notes = { old: oldCleanNotes, new: nextCleanNotes };
    }

    if (Object.keys(changes).length === 0) {
      await saveEventTypeLabel(id, nextEventType);
    return this.getBookingById(id, user);
    }

    const newRemaining = Math.max(0, newTotal - actualPaid - currentWaived);
    const priceDiff = newTotal - oldTotal;
    const commissionRate = Number(existing.commissionRate || 0);
    const commissionAmount = Number(((newTotal * commissionRate) / 100).toFixed(2));

    await prisma.$transaction(async (tx) => {
      let targetCustomerId = existing.customerId;
      const hallOwnerId = existing.hall.ownerId;

      if (nextCustomerPhone !== existing.customer?.phone) {
        const phoneMatch = await tx.customer.findUnique({
          where: {
            ownerId_phone: { ownerId: hallOwnerId, phone: nextCustomerPhone },
          },
        });
        if (phoneMatch && phoneMatch.id !== existing.customerId) {
          targetCustomerId = phoneMatch.id;
          await tx.customer.update({
            where: { id: phoneMatch.id },
            data: {
              name: nextCustomerName,
              email: nextCustomerEmail,
              address: nextCustomerAddress,
            },
          });
        } else if (existing.customerId) {
          await tx.customer.update({
            where: { id: existing.customerId },
            data: {
              name: nextCustomerName,
              phone: nextCustomerPhone,
              email: nextCustomerEmail,
              address: nextCustomerAddress,
            },
          });
        }
      } else if (existing.customerId) {
        await tx.customer.update({
          where: { id: existing.customerId },
          data: {
            name: nextCustomerName,
            email: nextCustomerEmail,
            address: nextCustomerAddress,
          },
        });
      }

      await tx.booking.update({
        where: { id },
        data: {
          customerId: targetCustomerId,
          customerName: nextCustomerName,
          customerPhone: nextCustomerPhone,
          eventDate: targetDate,
          eventType: toPrismaEventType(nextEventType),
          totalAmount: newTotal,
          remainingAmount: newRemaining,
          commissionAmount,
          notes: rebuiltNotes,
          status: nextStatus as BookingStatus,
          holdExpiresAt: null,
        },
      });

      const diffLines = Object.entries(changes).map(
        ([field, vals]) => `${field}: "${vals.old ?? "—"}" -> "${vals.new ?? "—"}"`
      );
      const priceNote =
        priceDiff !== 0
          ? ` | Price diff: ${priceDiff > 0 ? "+" : ""}PKR ${priceDiff.toLocaleString()}, New remaining: PKR ${newRemaining.toLocaleString()}`
          : "";

      await tx.bookingHistory.create({
        data: {
          bookingId: id,
          action: "BOOKING_EDITED",
          fromStatus: existing.status,
          toStatus: nextStatus as BookingStatus,
          performedBy: user.name || user.userId,
          notes: `Edited by ${user.name} on ${getKarachiDateString()}: ${diffLines.join("; ")}${priceNote}`,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: user.userId,
          action: "BOOKING_EDITED",
          details: {
            bookingId: id,
            bookingNumber: existing.bookingNumber,
            editedBy: user.name,
            editedDateKarachi: getKarachiDateString(),
            priceDifference: priceDiff,
            changes: changes as Prisma.InputJsonValue,
          },
        },
      });
    });

    await saveEventTypeLabel(id, nextEventType);
    return this.getBookingById(id, user);
  }

  async confirmBooking(
    id: string,
    data: { advanceAmount?: number; notes?: string | null },
    user: AuthPayload
  ) {
    const booking = await this.getBookingById(id, user);

    if (booking.status !== BookingStatus.HOLD) {
      throw new Error(`Only HOLD bookings can be confirmed. Current status is ${booking.status}.`);
    }

    const updated = await prisma.$transaction(async (tx) => {
      let additionalAdvance = 0;
      const currentWaived = Number(booking.waivedAmount || 0);
      if (data.advanceAmount && data.advanceAmount > 0) {
        additionalAdvance = data.advanceAmount;
        const currentAdv = Number(booking.advanceAmount);
        const total = Number(booking.totalAmount);
        const newAdv = currentAdv + additionalAdvance;
        if (newAdv + currentWaived > total) {
          throw new Error("Total advance + waived discount cannot exceed total booking amount.");
        }

        await tx.payment.create({
          data: {
            bookingId: id,
            amount: additionalAdvance,
            method: PaymentMethod.CASH,
            notes: "Confirmation payment",
          },
        });
      }

      const totalAdv = Number(booking.advanceAmount) + additionalAdvance;
      const total = Number(booking.totalAmount);
      const remaining = Math.max(0, total - totalAdv - currentWaived);

      const confirmed = await tx.booking.update({
        where: { id },
        data: {
          status: BookingStatus.CONFIRMED,
          advanceAmount: totalAdv,
          remainingAmount: remaining,
          holdExpiresAt: null, // Clear expiration once confirmed
          notes: data.notes || booking.notes,
        },
      });

      await tx.bookingHistory.create({
        data: {
          bookingId: id,
          action: "BOOKING_CONFIRMED",
          fromStatus: BookingStatus.HOLD,
          toStatus: BookingStatus.CONFIRMED,
          performedBy: user.userId,
          notes: `Booking confirmed by ${user.name}.`,
        },
      });

      return confirmed;
    });

    return updated;
  }

  async cancelBooking(
    id: string,
    user: AuthPayload,
    payload?:
      | string
      | {
          reason?: string;
          confirmed?: boolean;
          refund?: {
            amount?: number;
            method?: string;
            refundDate?: string | null;
            referenceNumber?: string | null;
            status?: "PENDING" | "COMPLETED";
            notes?: string | null;
          };
        }
  ) {
    const booking = await this.getBookingById(id, user);

    if (booking.status === BookingStatus.CANCELLED) {
      throw new Error("Booking is already cancelled.");
    }
    if (booking.status === BookingStatus.BLOCKED) {
      throw new Error("Blocked dates should be reopened/unblocked rather than cancelled.");
    }

    const reason =
      typeof payload === "string"
        ? payload.trim()
        : (payload?.reason || "").trim();
    if (!reason || reason.length < 2) {
      throw new Error("Please enter a valid cancellation reason.");
    }

    if (typeof payload === "object" && payload !== null && payload.confirmed === false) {
      throw new Error("Owner confirmation is required to cancel a booking.");
    }

    const requestedRefund =
      typeof payload === "object" && payload?.refund && Number(payload.refund.amount || 0) > 0
        ? payload.refund
        : null;

    if (requestedRefund) {
      const refundable = Number((booking as any).refundableBalance ?? booking.totalPaid ?? 0);
      if (Number(requestedRefund.amount) > refundable) {
        throw new Error(
          `Refund rejected: Requested PKR ${Number(requestedRefund.amount).toLocaleString()} exceeds available refundable balance of PKR ${refundable.toLocaleString()}.`
        );
      }
    }

    await refundService.ensureRefundSchema();

    await prisma.$transaction(async (tx) => {
      await tx.booking.update({
        where: { id },
        data: {
          status: BookingStatus.CANCELLED,
          holdExpiresAt: null,
        },
      });

      await tx.$executeRaw`
        UPDATE "bookings"
        SET "cancellationReason" = ${reason},
            "cancelledAt" = NOW()
        WHERE "id" = ${id}
      `;

      await tx.bookingHistory.create({
        data: {
          bookingId: id,
          action: "BOOKING_CANCELLED",
          fromStatus: booking.status,
          toStatus: BookingStatus.CANCELLED,
          performedBy: user.name || user.userId,
          notes: `Cancelled by ${user.name} on ${getKarachiDateString()}. Reason: ${reason}. Original payments preserved.`,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: user.userId,
          action: "BOOKING_CANCELLED",
          details: {
            bookingId: id,
            bookingNumber: booking.bookingNumber,
            reason,
            originalPaid: booking.totalPaid,
          },
        },
      });
    });

    let refundRecord = null;
    if (requestedRefund && Number(requestedRefund.amount || 0) > 0) {
      refundRecord = await refundService.createRefund(
        {
          bookingId: id,
          amount: Number(requestedRefund.amount),
          method: requestedRefund.method || "CASH",
          refundDate: requestedRefund.refundDate || null,
          referenceNumber: requestedRefund.referenceNumber || null,
          reason,
          status: requestedRefund.status || "COMPLETED",
          notes: requestedRefund.notes || null,
        },
        user
      );
    }

    const updatedBooking = await this.getBookingById(id, user);
    return { booking: updatedBooking, refund: refundRecord };
  }

  async blockDate(
    data: { hallId: string; date: string; reason: string; session?: "DAY" | "NIGHT" | "BOTH" },
    user: AuthPayload
  ) {
    let targetHallId = data.hallId;
    if (isOwnerOrStaff(user)) {
      const ownerHall = await prisma.hall.findFirst({
        where: { ownerId: getEffectiveOwnerId(user) },
      });
      if (ownerHall) {
        targetHallId = ownerHall.id;
      }
    }

    const hall = await prisma.hall.findUnique({ where: { id: targetHallId } });
    if (!hall) {
      throw new Error("Hall not found.");
    }

    if (hall.status === HallStatus.SUSPENDED) {
      throw new Error("This wedding hall is currently disabled. Dates cannot be blocked for a disabled hall.");
    }

    if (hall.status !== HallStatus.APPROVED) {
      throw new Error("This wedding hall is not active. Dates can only be blocked for approved halls.");
    }

    if (isOwnerOrStaff(user) && hall.ownerId !== getEffectiveOwnerId(user)) {
      throw new Error("Access denied: You cannot block dates for another owner's hall.");
    }

    const targetSession = data.session || "BOTH";

    // Check if an active booking already exists for this specific session
    const activeBookings = await prisma.booking.findMany({
      where: {
        hallId: targetHallId,
        eventDate: data.date,
        status: { in: [BookingStatus.HOLD, BookingStatus.CONFIRMED, BookingStatus.BLOCKED] },
      },
    });

    const hasConflict = activeBookings.some((b) => {
      const bSession = b.notes?.includes("[SESSION:NIGHT]") ? "NIGHT" : "DAY";
      if (targetSession === "BOTH") return true;
      return bSession === targetSession;
    });

    if (hasConflict) {
      throw new Error(`Cannot block date: A booking already exists for the ${targetSession} session on this date.`);
    }

    const cleanText = data.reason.replace(/\[SESSION:[^\]]+\]/g, "").trim();
    const sessionTag = `[SESSION:${targetSession}] ${cleanText}`.trim();

    // Check if a blocked date record already exists for this date
    const existing = await prisma.blockedDate.findUnique({
      where: {
        hallId_date: {
          hallId: targetHallId,
          date: data.date,
        },
      },
    });

    if (existing) {
      const updatedReason = `[SESSION:BOTH] ${cleanText}`.trim();
      return prisma.blockedDate.update({
        where: { id: existing.id },
        data: { reason: updatedReason },
      });
    }

    const blocked = await prisma.blockedDate.create({
      data: {
        hallId: targetHallId,
        date: data.date,
        reason: sessionTag,
        blockedBy: user.userId,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: user.userId,
        action: "DATE_BLOCKED",
        details: { hallId: data.hallId, date: data.date, reason: sessionTag, session: targetSession },
      },
    });

    return blocked;
  }

  async unblockDate(id: string, user: AuthPayload) {
    const blocked = await prisma.blockedDate.findUnique({
      where: { id },
      include: { hall: true },
    });
    if (!blocked) {
      throw new Error("Blocked date record not found.");
    }

    if (isOwnerOrStaff(user) && blocked.hall.ownerId !== getEffectiveOwnerId(user)) {
      throw new Error("Access denied.");
    }

    await prisma.blockedDate.delete({ where: { id } });

    await prisma.auditLog.create({
      data: {
        userId: user.userId,
        action: "DATE_UNBLOCKED",
        details: { hallId: blocked.hallId, date: blocked.date },
      },
    });
  }

  /**
   * Calendar Availability Source of Truth:
   * Returns calendar event records mapped with independent Day & Night session data:
   * - RED: CONFIRMED
   * - YELLOW: HOLD / TOKEN
   * - BLACK: BLOCKED
   * - GREEN: AVAILABLE
   */
  async getAvailability(hallId: string, year?: number, month?: number, user?: AuthPayload) {
    const isAll = !hallId || hallId === "ALL";
    let halls: any[] = [];

    if (isAll) {
      if (user && isOwnerOrStaff(user)) {
        halls = await prisma.hall.findMany({
          where: { ownerId: getEffectiveOwnerId(user), status: HallStatus.APPROVED },
        });
      } else {
        halls = await prisma.hall.findMany({
          where: { status: HallStatus.APPROVED },
        });
      }
    } else {
      const hall = await prisma.hall.findUnique({ where: { id: hallId } });
      if (!hall) {
        throw new Error("Hall not found.");
      }
      if (user && isOwnerOrStaff(user) && hall.ownerId !== getEffectiveOwnerId(user)) {
        throw new Error("Access denied: You cannot view availability for another owner's hall.");
      }
      halls = [hall];
    }

    const hallIds = halls.map((h) => h.id);

    // Fetch active bookings: HOLD and CONFIRMED (exclude soft-deleted from recycle bin)
    const activeBookings = await prisma.booking.findMany({
      where: {
        hallId: { in: hallIds },
        status: { in: [BookingStatus.HOLD, BookingStatus.CONFIRMED] },
        isDeleted: false,
      },
      include: {
        hall: { select: { id: true, name: true, city: true } },
        customer: { select: { name: true, phone: true } },
      },
    });

    // Fetch blocked dates
    const blockedDates = await prisma.blockedDate.findMany({
      where: { hallId: { in: hallIds } },
      include: {
        hall: { select: { id: true, name: true, city: true } },
      },
    });

    // Map bookings to calendar events with explicit session
    const eventTypeLabelMap = await getEventTypeLabelsByBookingIds(activeBookings.map((b) => b.id));
    const bookingEvents = activeBookings.map((b) => {
      const session: "DAY" | "NIGHT" = b.notes?.includes("[SESSION:NIGHT]") ? "NIGHT" : "DAY";
      const icon = session === "NIGHT" ? "🌙 Night" : "☀️ Day";
      const hallSuffix = isAll && b.hall?.name ? ` • ${b.hall.name}` : "";
      return {
        id: b.id,
        title: `${b.status === "CONFIRMED" ? "CONFIRMED" : "HOLD"}: ${icon} - ${b.customerName}${hallSuffix}`,
        start: b.eventDate,
        end: b.eventDate,
        status: b.status,
        eventType: eventTypeLabelMap[b.id] || b.eventType,
        session,
        color: b.status === "CONFIRMED" ? "RED" : "YELLOW",
        bookingNumber: b.bookingNumber,
        customerName: b.customerName,
        customerPhone: b.customerPhone,
        totalAmount: Number(b.totalAmount),
        advanceAmount: Number(b.advanceAmount),
        waivedAmount: Number(b.waivedAmount || 0),
        waiveReason: b.waiveReason || null,
        waivedAt: b.waivedAt || null,
        remainingAmount: Number(b.remainingAmount),
        holdExpiresAt: b.holdExpiresAt,
        notes: b.notes,
        hallId: b.hallId,
        hallName: b.hall?.name,
      };
    });

    // Map blocked dates (creates DAY and/or NIGHT event based on session tag)
    const blockedEvents: any[] = [];
    for (const bd of blockedDates) {
      const r = bd.reason || "";
      const isDay = r.includes("[SESSION:DAY]") || r.includes("[SESSION:BOTH]") || !r.includes("[SESSION:");
      const isNight = r.includes("[SESSION:NIGHT]") || r.includes("[SESSION:BOTH]") || !r.includes("[SESSION:");
      const hallSuffix = isAll && bd.hall?.name ? ` • ${bd.hall.name}` : "";
      const cleanReason = bd.reason?.replace(/\[SESSION:[^\]]+\]/g, "").trim() || "Maintenance";

      if (isDay) {
        blockedEvents.push({
          id: `${bd.id}-day`,
          realId: bd.id,
          title: `BLOCKED: ☀️ Day - ${cleanReason}${hallSuffix}`,
          start: bd.date,
          end: bd.date,
          status: "BLOCKED",
          session: "DAY",
          color: "BLACK",
          reason: bd.reason,
          hallId: bd.hallId,
          hallName: bd.hall?.name,
        });
      }
      if (isNight) {
        blockedEvents.push({
          id: `${bd.id}-night`,
          realId: bd.id,
          title: `BLOCKED: 🌙 Night - ${cleanReason}${hallSuffix}`,
          start: bd.date,
          end: bd.date,
          status: "BLOCKED",
          session: "NIGHT",
          color: "BLACK",
          reason: bd.reason,
          hallId: bd.hallId,
          hallName: bd.hall?.name,
        });
      }
    }

    const events = [...bookingEvents, ...blockedEvents];

    return {
      hall: isAll
        ? { id: "ALL", name: "All My Halls", city: "All Locations" }
        : { id: halls[0]?.id || "", name: halls[0]?.name || "Wedding Hall", city: halls[0]?.city || "" },
      events,
    };
  }

  /**
   * RECYCLE BIN METHODS:
   * Allows owners to soft-delete bookings into a Recycle Bin,
   * completely removing them from active views, calendar availability, and reports.
   * Owners can then Restore or Permanently Delete them.
   */
  async moveToRecycleBin(id: string, user: AuthPayload) {
    const booking = await prisma.booking.findUnique({
      where: { id },
      include: { hall: true },
    });

    if (!booking) {
      throw new Error("Booking not found.");
    }

    if (isOwnerOrStaff(user) && booking.hall.ownerId !== getEffectiveOwnerId(user)) {
      throw new Error("Access denied: You do not own this hall booking.");
    }

    const updated = await prisma.booking.update({
      where: { id },
      data: {
        isDeleted: true,
        deletedAt: new Date(),
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: user.userId,
        action: "BOOKING_MOVED_TO_RECYCLE_BIN",
        details: { bookingId: id, bookingNumber: booking.bookingNumber, customerName: booking.customerName },
      },
    });

    return updated;
  }

  async getRecycleBin(user: AuthPayload) {
    const where: Prisma.BookingWhereInput = { isDeleted: true };
    if (isOwnerOrStaff(user)) {
      where.hall = { ownerId: getEffectiveOwnerId(user) };
    }

    const deletedBookings = await prisma.booking.findMany({
      where,
      orderBy: { deletedAt: "desc" },
      include: {
        hall: { select: { id: true, name: true, city: true } },
        customer: true,
      },
    });

    const recycleEventTypeMap = await getEventTypeLabelsByBookingIds(deletedBookings.map((b) => b.id));
    return {
      bookings: deletedBookings.map((b) => ({
        ...b,
        eventType: recycleEventTypeMap[b.id] || b.eventType,
      })),
    };
  }

  async restoreFromRecycleBin(id: string, user: AuthPayload) {
    const booking = await prisma.booking.findUnique({
      where: { id },
      include: { hall: true },
    });

    if (!booking) {
      throw new Error("Booking not found in Recycle Bin.");
    }

    if (isOwnerOrStaff(user) && booking.hall.ownerId !== getEffectiveOwnerId(user)) {
      throw new Error("Access denied.");
    }

    // Check if another active booking exists on the same hall/date/session
    const bookingSession = booking.notes?.includes("[SESSION:NIGHT]") ? "NIGHT" : "DAY";
    const conflict = await prisma.booking.findFirst({
      where: {
        hallId: booking.hallId,
        eventDate: booking.eventDate,
        isDeleted: false,
        status: { in: [BookingStatus.HOLD, BookingStatus.CONFIRMED] },
        notes: { contains: `[SESSION:${bookingSession}]` },
      },
    });

    if (conflict) {
      throw new Error(
        `Cannot restore: The ${bookingSession} session on ${booking.eventDate} is already reserved by another booking (${conflict.bookingNumber}).`
      );
    }

    const restored = await prisma.booking.update({
      where: { id },
      data: {
        isDeleted: false,
        deletedAt: null,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: user.userId,
        action: "BOOKING_RESTORED",
        details: { bookingId: id, bookingNumber: booking.bookingNumber },
      },
    });

    return restored;
  }

  async permanentlyDelete(id: string, user: AuthPayload) {
    const booking = await prisma.booking.findUnique({
      where: { id },
      include: { hall: true },
    });

    if (!booking) {
      throw new Error("Booking not found.");
    }

    if (isOwnerOrStaff(user) && booking.hall.ownerId !== getEffectiveOwnerId(user)) {
      throw new Error("Access denied.");
    }

    // Cascade delete payments and history, and clean up orphaned customer
    const customerId = booking.customerId;
    await prisma.$transaction(async (tx) => {
      await tx.payment.deleteMany({ where: { bookingId: id } });
      await tx.bookingHistory.deleteMany({ where: { bookingId: id } });
      await tx.booking.delete({ where: { id } });

      if (customerId) {
        const remainingActive = await tx.booking.count({
          where: { customerId, isDeleted: false },
        });
        if (remainingActive === 0) {
          await tx.customer.delete({ where: { id: customerId } }).catch(() => {});
        }
      }
    });

    await prisma.auditLog.create({
      data: {
        userId: user.userId,
        action: "BOOKING_PERMANENTLY_DELETED",
        details: { bookingId: id, bookingNumber: booking.bookingNumber },
      },
    });

    return { message: "Booking permanently deleted." };
  }

  async emptyRecycleBin(user: AuthPayload) {
    const where: Prisma.BookingWhereInput = { isDeleted: true };
    const effectiveOwnerId = getEffectiveOwnerId(user);
    if (isOwnerOrStaff(user)) {
      where.hall = { ownerId: effectiveOwnerId };
    }

    const toDelete = await prisma.booking.findMany({
      where,
      select: { id: true },
    });

    const ids = toDelete.map((b) => b.id);
    if (ids.length > 0) {
      await prisma.$transaction(async (tx) => {
        await tx.payment.deleteMany({ where: { bookingId: { in: ids } } });
        await tx.bookingHistory.deleteMany({ where: { bookingId: { in: ids } } });
        await tx.booking.deleteMany({ where: { id: { in: ids } } });

        // Clean up orphaned customers belonging to this owner who now have 0 active bookings
        if (isOwnerOrStaff(user)) {
          const ownerCustomers = await tx.customer.findMany({
            where: { ownerId: effectiveOwnerId },
            include: { bookings: { where: { isDeleted: false } } },
          });
          const orphanIds = ownerCustomers.filter((c) => c.bookings.length === 0).map((c) => c.id);
          if (orphanIds.length > 0) {
            await tx.customer.deleteMany({ where: { id: { in: orphanIds } } });
          }
        }
      });
    }

    await prisma.auditLog.create({
      data: {
        userId: user.userId,
        action: "RECYCLE_BIN_EMPTIED",
        details: { deletedCount: ids.length },
      },
    });

    return { count: ids.length, message: "Recycle bin emptied successfully." };
  }
}

export const bookingService = new BookingService();
