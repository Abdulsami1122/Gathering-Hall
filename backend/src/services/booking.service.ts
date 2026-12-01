import { prisma } from "../config/prisma.js";
import { BookingStatus, EventType, Role, PaymentMethod, PaymentStatus, Prisma, HallStatus } from "@prisma/client";
import { AuthPayload } from "../types/user.types.js";
import { computeBookingFinancials } from "../utils/financials.js";

export class BookingService {
  /**
   * Helper to generate a unique booking number: e.g. BK-20261120-XXXX
   */
  private generateBookingNumber(): string {
    const dateStr = new Date().toISOString().slice(0, 10).replace(/-/g, "");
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
      eventType?: EventType;
      status?: "HOLD" | "CONFIRMED";
      totalAmount: number;
      advanceAmount?: number;
      holdHours?: number; // 24 or 48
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

    // STRICT SINGLE HALL ENFORCEMENT: For Hall Owner, automatically resolve to their single hall
    let targetHallId = data.hallId;
    if (user.role === Role.HALL_OWNER) {
      const ownerHall = await prisma.hall.findFirst({
        where: { ownerId: user.userId },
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

    if (user.role === Role.HALL_OWNER && hall.ownerId !== user.userId) {
      throw new Error("Access denied: You cannot create bookings for another owner's hall.");
    }

    // Determine target owner for customer ledger
    const ownerId = hall.ownerId;

    // Calculate hold expiration if HOLD
    let holdExpiresAt: Date | null = null;
    const bookingStatus = data.status === "CONFIRMED" ? BookingStatus.CONFIRMED : BookingStatus.HOLD;
    if (bookingStatus === BookingStatus.HOLD) {
      const hours = data.holdHours === 48 ? 48 : 24;
      holdExpiresAt = new Date();
      holdExpiresAt.setHours(holdExpiresAt.getHours() + hours);
    }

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
      const newBooking = await tx.booking.create({
        data: {
          bookingNumber,
          hallId: targetHallId,
          customerId: customer.id,
          customerName: customer.name,
          customerPhone: customer.phone,
          eventDate: data.eventDate,
          eventType: data.eventType || EventType.BARAT,
          status: bookingStatus,
          totalAmount: total,
          advanceAmount: advance,
          remainingAmount: remaining,
          holdExpiresAt,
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

    await prisma.auditLog.create({
      data: {
        userId: user.userId,
        action: "BOOKING_CREATED",
        details: { bookingId: booking.id, bookingNumber: booking.bookingNumber, hallId: booking.hallId, date: booking.eventDate },
      },
    });

    const fin = computeBookingFinancials(booking);
    return {
      ...booking,
      totalBookingAmount: fin.totalBookingAmount,
      totalPaid: fin.totalPaid,
      advanceAmount: fin.totalPaid,
      waivedAmount: fin.waivedAmount,
      remainingAmount: fin.remainingBalance,
      netAgreedRevenue: fin.netAgreedRevenue,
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

    // STRICT RBAC: Hall Owner can ONLY see bookings for their own halls!
    if (user.role === Role.HALL_OWNER) {
      where.hall = { ownerId: user.userId };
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

    if (params.search) {
      const q = params.search.trim();
      where.OR = [
        { customerName: { contains: q, mode: "insensitive" } },
        { customerPhone: { contains: q, mode: "insensitive" } },
        { bookingNumber: { contains: q, mode: "insensitive" } },
      ];
    }

    // If status is BLOCKED, query the blocked_dates table
    if ((params.status as string) === "BLOCKED") {
      const blockedWhere: Prisma.BlockedDateWhereInput = {};
      if (user.role === Role.HALL_OWNER) {
        blockedWhere.hall = { ownerId: user.userId };
      } else if (params.ownerId) {
        blockedWhere.hall = { ownerId: params.ownerId };
      }
      if (params.hallId && params.hallId !== "ALL") {
        blockedWhere.hallId = params.hallId;
      }
      if (params.eventDate) {
        blockedWhere.date = params.eventDate;
      } else if (params.startDate || params.endDate) {
        blockedWhere.date = {
          ...(params.startDate ? { gte: params.startDate } : {}),
          ...(params.endDate ? { lte: params.endDate } : {}),
        };
      }
      if (params.search) {
        const q = params.search.trim();
        blockedWhere.OR = [
          { reason: { contains: q, mode: "insensitive" } },
          { hall: { name: { contains: q, mode: "insensitive" } } },
        ];
      }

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
        },
      }),
    ]);

    // Also include blocked dates when viewing ALL bookings
    if (!params.status || (params.status as string) === "ALL") {
      const blockedWhere: Prisma.BlockedDateWhereInput = {};
      if (user.role === Role.HALL_OWNER) {
        blockedWhere.hall = { ownerId: user.userId };
      } else if (params.ownerId) {
        blockedWhere.hall = { ownerId: params.ownerId };
      }
      if (params.hallId && params.hallId !== "ALL") {
        blockedWhere.hallId = params.hallId;
      }
      if (params.eventDate) {
        blockedWhere.date = params.eventDate;
      } else if (params.startDate || params.endDate) {
        blockedWhere.date = {
          ...(params.startDate ? { gte: params.startDate } : {}),
          ...(params.endDate ? { lte: params.endDate } : {}),
        };
      }
      if (params.search) {
        const q = params.search.trim();
        blockedWhere.OR = [
          { reason: { contains: q, mode: "insensitive" } },
          { hall: { name: { contains: q, mode: "insensitive" } } },
        ];
      }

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

      const enrichedBookings = bookings.map((b) => {
        const fin = computeBookingFinancials(b);
        return {
          ...b,
          totalBookingAmount: fin.totalBookingAmount,
          totalPaid: fin.totalPaid,
          advanceAmount: fin.totalPaid,
          waivedAmount: fin.waivedAmount,
          remainingAmount: fin.remainingBalance,
          netAgreedRevenue: fin.netAgreedRevenue,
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

    const enrichedBookings = bookings.map((b) => {
      const fin = computeBookingFinancials(b);
      return {
        ...b,
        totalBookingAmount: fin.totalBookingAmount,
        totalPaid: fin.totalPaid,
        advanceAmount: fin.totalPaid,
        waivedAmount: fin.waivedAmount,
        remainingAmount: fin.remainingBalance,
        netAgreedRevenue: fin.netAgreedRevenue,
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
    if (user.role === Role.HALL_OWNER && booking.hall.ownerId !== user.userId) {
      throw new Error("Access denied: You do not own the hall for this booking.");
    }

    const fin = computeBookingFinancials(booking);
    return {
      ...booking,
      totalBookingAmount: fin.totalBookingAmount,
      totalPaid: fin.totalPaid,
      advanceAmount: fin.totalPaid,
      waivedAmount: fin.waivedAmount,
      remainingAmount: fin.remainingBalance,
      netAgreedRevenue: fin.netAgreedRevenue,
      paymentStatus: fin.paymentStatus,
    };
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

  async cancelBooking(id: string, user: AuthPayload, reason?: string) {
    const booking = await this.getBookingById(id, user);

    if (booking.status === BookingStatus.CANCELLED) {
      throw new Error("Booking is already cancelled.");
    }

    const updated = await prisma.$transaction(async (tx) => {
      const cancelled = await tx.booking.update({
        where: { id },
        data: {
          status: BookingStatus.CANCELLED,
        },
      });

      await tx.bookingHistory.create({
        data: {
          bookingId: id,
          action: "BOOKING_CANCELLED",
          fromStatus: booking.status,
          toStatus: BookingStatus.CANCELLED,
          performedBy: user.userId,
          notes: reason ? `Cancelled. Reason: ${reason}` : `Cancelled by ${user.name}. Date released.`,
        },
      });

      return cancelled;
    });

    return updated;
  }

  async extendHold(id: string, additionalHours: number, user: AuthPayload) {
    const booking = await this.getBookingById(id, user);

    if (booking.status !== BookingStatus.HOLD) {
      throw new Error("Only HOLD bookings can have their hold duration extended.");
    }

    const currentExpiry = booking.holdExpiresAt || new Date();
    const newExpiry = new Date(currentExpiry);
    newExpiry.setHours(newExpiry.getHours() + additionalHours);

    const updated = await prisma.booking.update({
      where: { id },
      data: { holdExpiresAt: newExpiry },
    });

    await prisma.bookingHistory.create({
      data: {
        bookingId: id,
        action: "HOLD_EXTENDED",
        performedBy: user.userId,
        notes: `Hold extended by ${additionalHours} hours until ${newExpiry.toISOString()}.`,
      },
    });

    return updated;
  }

  async blockDate(
    data: { hallId: string; date: string; reason: string; session?: "DAY" | "NIGHT" | "BOTH" },
    user: AuthPayload
  ) {
    let targetHallId = data.hallId;
    if (user.role === Role.HALL_OWNER) {
      const ownerHall = await prisma.hall.findFirst({
        where: { ownerId: user.userId },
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

    if (user.role === Role.HALL_OWNER && hall.ownerId !== user.userId) {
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

    if (user.role === Role.HALL_OWNER && blocked.hall.ownerId !== user.userId) {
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
      if (user && user.role === Role.HALL_OWNER) {
        halls = await prisma.hall.findMany({
          where: { ownerId: user.userId, status: HallStatus.APPROVED },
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
      if (user && user.role === Role.HALL_OWNER && hall.ownerId !== user.userId) {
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

    if (user.role === Role.HALL_OWNER && booking.hall.ownerId !== user.userId) {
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
    if (user.role === Role.HALL_OWNER) {
      where.hall = { ownerId: user.userId };
    }

    const deletedBookings = await prisma.booking.findMany({
      where,
      orderBy: { deletedAt: "desc" },
      include: {
        hall: { select: { id: true, name: true, city: true } },
        customer: true,
      },
    });

    return { bookings: deletedBookings };
  }

  async restoreFromRecycleBin(id: string, user: AuthPayload) {
    const booking = await prisma.booking.findUnique({
      where: { id },
      include: { hall: true },
    });

    if (!booking) {
      throw new Error("Booking not found in Recycle Bin.");
    }

    if (user.role === Role.HALL_OWNER && booking.hall.ownerId !== user.userId) {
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

    if (user.role === Role.HALL_OWNER && booking.hall.ownerId !== user.userId) {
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
    if (user.role === Role.HALL_OWNER) {
      where.hall = { ownerId: user.userId };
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
        if (user.role === Role.HALL_OWNER) {
          const ownerCustomers = await tx.customer.findMany({
            where: { ownerId: user.userId },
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
