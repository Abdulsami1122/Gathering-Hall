import { prisma } from "../config/prisma.js";
import { BookingStatus, PaymentStatus, Role, OwnerStatus } from "@prisma/client";
import { AuthPayload } from "../types/user.types.js";
import { computeBookingFinancials } from "../utils/financials.js";
import {
  getKarachiDateParts,
  getKarachiDateString,
  getKarachiYearMonth,
  karachiEndOfDay,
  karachiStartOfDay,
} from "../utils/karachiDate.js";
import { getEffectiveOwnerId, isOwnerOrStaff } from "../utils/permissions.js";
import { getHiddenOwnerIds } from "../utils/staffSchema.js";
import { getEventTypeLabelsByBookingIds } from "../utils/eventTypes.js";
import { refundService } from "./refund.service.js";

export class ReportService {
  async getOverview(user: AuthPayload, dateRange?: { startDate?: string; endDate?: string }) {
    const karachiNow = getKarachiDateParts();
    const today = karachiNow.dateStr;
    const currentYear = karachiNow.year;
    const currentMonthPrefix = karachiNow.yearMonth; // "YYYY-MM" in Asia/Karachi
    const hasDateFilter = Boolean(dateRange?.startDate || dateRange?.endDate);
    const eventDateFilter: any = hasDateFilter
      ? {
          ...(dateRange?.startDate ? { gte: dateRange.startDate } : {}),
          ...(dateRange?.endDate ? { lte: dateRange.endDate } : {}),
        }
      : undefined;

    if (user.role === Role.SUPER_ADMIN) {
      const staffIds = await getHiddenOwnerIds();
      const nonStaffOwnerFilter = staffIds.length > 0 ? { id: { notIn: staffIds } } : {};
      // halls/bookings of owners in the recycle bin are left out of the platform totals
      const liveHallWhere = staffIds.length > 0 ? { ownerId: { notIn: staffIds } } : {};
      // SUPER ADMIN GLOBAL OVERVIEW
      const [
        totalHalls,
        approvedHalls,
        totalOwners,
        approvedOwners,
        blockedOwners,
        totalBookings,
        confirmedBookings,
        holdBookings,
        bookingsThisMonth,
      ] = await Promise.all([
        prisma.hall.count({ where: liveHallWhere }),
        prisma.hall.count({ where: { status: "APPROVED", ...liveHallWhere } }),
        prisma.user.count({ where: { role: Role.HALL_OWNER, ...nonStaffOwnerFilter } }),
        prisma.user.count({ where: { role: Role.HALL_OWNER, status: OwnerStatus.APPROVED, ...nonStaffOwnerFilter } }),
        prisma.user.count({ where: { role: Role.HALL_OWNER, status: OwnerStatus.BLOCKED, ...nonStaffOwnerFilter } }),
        prisma.booking.count({ where: { isDeleted: false, hall: liveHallWhere } }),
        prisma.booking.count({ where: { status: BookingStatus.CONFIRMED, isDeleted: false, hall: liveHallWhere } }),
        prisma.booking.count({ where: { status: BookingStatus.HOLD, isDeleted: false, hall: liveHallWhere } }),
        prisma.booking.count({ where: { eventDate: { startsWith: currentMonthPrefix }, isDeleted: false, hall: liveHallWhere } }),
      ]);

      // Financials
      const allConfirmedBookings = await prisma.booking.findMany({
        where: { status: BookingStatus.CONFIRMED, isDeleted: false, hall: liveHallWhere },
        select: {
          totalAmount: true,
          advanceAmount: true,
          waivedAmount: true,
          remainingAmount: true,
          commissionAmount: true,
        },
      });

      let totalGrossRevenue = 0;
      let totalWaived = 0;
      let totalRevenue = 0;
      let totalAdvance = 0;
      let totalRemaining = 0;
      let totalCommission = 0;

      for (const b of allConfirmedBookings) {
        const gross = Number(b.totalAmount);
        const waived = Number(b.waivedAmount || 0);
        totalGrossRevenue += gross;
        totalWaived += waived;
        totalRevenue += Math.max(0, gross - waived);
        totalAdvance += Number(b.advanceAmount);
        totalRemaining += Number(b.remainingAmount);
        totalCommission += Number(b.commissionAmount);
      }

      // Monthly revenue chart (past 6 months)
      const monthlyChart = await this.getMonthlyRevenueChart();

      // Recent 5 bookings
      const recentBookings = await prisma.booking.findMany({
        where: { isDeleted: false, hall: liveHallWhere },
        take: 5,
        orderBy: { createdAt: "desc" },
        include: {
          hall: { select: { name: true } },
        },
      });

      // Recent 5 registered owners
      const recentOwners = await prisma.user.findMany({
        where: { role: Role.HALL_OWNER, ...nonStaffOwnerFilter },
        take: 5,
        orderBy: { createdAt: "desc" },
        select: { id: true, name: true, email: true, phone: true, status: true, createdAt: true },
      });

      return {
        role: Role.SUPER_ADMIN,
        totalHalls,
        approvedHalls,
        totalOwners,
        approvedOwners,
        blockedOwners,
        totalBookings,
        confirmedBookings,
        holdBookings,
        bookingsThisMonth,
        totalRevenue,
        totalAdvanceReceived: totalAdvance,
        totalRemainingAmount: totalRemaining,
        totalCommissionEarned: totalCommission,
        monthlyChart,
        recentBookings,
        recentOwners,
      };
    } else {
      // HALL OWNER / AUTHORIZED STAFF DASHBOARD OVERVIEW (Scoped to Owner's Data)
      const ownerId = getEffectiveOwnerId(user);
      const baseBookingWhere: any = {
        hall: { ownerId },
        isDeleted: false,
        ...(eventDateFilter ? { eventDate: eventDateFilter } : {}),
      };

      const [
        myHallsCount,
        totalBookings,
        confirmedBookings,
        holdBookings,
        todayBookings,
        upcomingBookings,
      ] = await Promise.all([
        prisma.hall.count({ where: { ownerId } }),
        prisma.booking.count({ where: baseBookingWhere }),
        prisma.booking.count({ where: { ...baseBookingWhere, status: BookingStatus.CONFIRMED } }),
        prisma.booking.count({ where: { ...baseBookingWhere, status: BookingStatus.HOLD } }),
        prisma.booking.count({
          where: {
            hall: { ownerId },
            eventDate: eventDateFilter || today,
            status: { in: ["HOLD", "CONFIRMED"] },
            isDeleted: false,
          },
        }),
        prisma.booking.count({
          where: {
            hall: { ownerId },
            eventDate: eventDateFilter || { gte: today },
            status: { in: ["HOLD", "CONFIRMED"] },
            isDeleted: false,
          },
        }),
      ]);

      const ownerBookings = await prisma.booking.findMany({
        where: {
          ...baseBookingWhere,
          status: { in: [BookingStatus.CONFIRMED, BookingStatus.HOLD, BookingStatus.CANCELLED] },
        },
        select: {
          id: true,
          totalAmount: true,
          advanceAmount: true,
          waivedAmount: true,
          remainingAmount: true,
          status: true,
          eventDate: true,
          payments: {
            where: { status: PaymentStatus.COMPLETED },
            select: { amount: true, status: true, paymentDate: true },
          },
        },
      });

      const bookingIds = ownerBookings.map((b) => b.id);
      const refundsMap = await refundService.getRefundsByBookingIds(bookingIds);

      let totalGrossRevenue = 0;
      let totalWaived = 0;
      let totalRevenue = 0;
      let advanceReceived = 0;
      let remainingPayments = 0;
      let totalRefunded = 0;
      let pendingRefundAmount = 0;

      for (const b of ownerBookings) {
        const refunds = refundsMap[b.id] || [];
        const fin = computeBookingFinancials({ ...b, refunds });
        // Preserved payments & refunds apply across all bookings (including cancelled retained amounts)
        advanceReceived += fin.totalPaid;
        totalRefunded += fin.totalRefunded;
        pendingRefundAmount += fin.pendingRefundAmount;

        // Gross/Waived/Remaining receivables apply to active bookings only
        if (b.status === BookingStatus.CONFIRMED || b.status === BookingStatus.HOLD) {
          totalGrossRevenue += fin.totalBookingAmount;
          totalWaived += fin.waivedAmount;
          totalRevenue += fin.netAgreedRevenue;
          remainingPayments += fin.remainingBalance;
        }
      }

      const netIncome = Math.max(0, advanceReceived - totalRefunded);

      // Current month's cash income strictly uses actual Payment.paymentDate minus COMPLETED refunds in Asia/Karachi
      await refundService.ensureRefundSchema();
      const [monthlyPayments, ownerRefundsRes] = await Promise.all([
        prisma.payment.findMany({
          where: {
            status: PaymentStatus.COMPLETED,
            booking: {
              hall: { ownerId },
              isDeleted: false,
              status: { in: [BookingStatus.CONFIRMED, BookingStatus.HOLD, BookingStatus.CANCELLED] },
            },
          },
          select: { amount: true, paymentDate: true },
        }),
        refundService.getAllRefunds({}, user),
      ]);

      const monthlyGrossReceived = monthlyPayments.reduce((acc, p) => {
        return getKarachiYearMonth(new Date(p.paymentDate)) === currentMonthPrefix
          ? acc + Number(p.amount || 0)
          : acc;
      }, 0);
      const monthlyRefunded = (ownerRefundsRes?.refunds || [])
        .filter((r) => r.status === "COMPLETED" && getKarachiYearMonth(new Date(r.refundDate)) === currentMonthPrefix)
        .reduce((acc, r) => acc + Number(r.amount || 0), 0);
      const monthlyIncome = Math.max(0, monthlyGrossReceived - monthlyRefunded);

      // Cash collected & refunded strictly by Payment Date / Refund Date within selected date range (Asia/Karachi)
      const normStart = dateRange?.startDate?.trim().slice(0, 10);
      const normEnd = dateRange?.endDate?.trim().slice(0, 10);
      const isDateInSelectedRange = (dateStr: string) => {
        if (!hasDateFilter) return true;
        if (normStart && dateStr < normStart) return false;
        if (normEnd && dateStr > normEnd) return false;
        return true;
      };

      let periodGrossReceived = 0;
      let periodPaymentsCount = 0;
      for (const p of monthlyPayments) {
        const pDate = getKarachiDateString(new Date(p.paymentDate));
        if (isDateInSelectedRange(pDate)) {
          periodGrossReceived += Number(p.amount || 0);
          periodPaymentsCount += 1;
        }
      }

      let periodRefunded = 0;
      let periodRefundsCount = 0;
      for (const r of ownerRefundsRes?.refunds || []) {
        if (r.status === "COMPLETED") {
          const rDate = getKarachiDateString(new Date(r.refundDate));
          if (isDateInSelectedRange(rDate)) {
            periodRefunded += Number(r.amount || 0);
            periodRefundsCount += 1;
          }
        }
      }

      const cashActivity = {
        grossReceived: periodGrossReceived,
        refunded: periodRefunded,
        netCashReceived: Math.max(0, periodGrossReceived - periodRefunded),
        paymentsCount: periodPaymentsCount,
        refundsCount: periodRefundsCount,
      };

      // Bookings created within selected date range (strictly by Booking.createdAt in Asia/Karachi)
      const createdAtStart = dateRange?.startDate ? karachiStartOfDay(dateRange.startDate) : undefined;
      const createdAtEnd = dateRange?.endDate ? karachiEndOfDay(dateRange.endDate) : undefined;
      const createdAtFilter: any =
        createdAtStart || createdAtEnd
          ? {
              ...(createdAtStart ? { gte: createdAtStart } : {}),
              ...(createdAtEnd ? { lte: createdAtEnd } : {}),
            }
          : undefined;

      const createdBookingsRows = await prisma.booking.findMany({
        where: {
          hall: { ownerId },
          isDeleted: false,
          status: { in: [BookingStatus.CONFIRMED, BookingStatus.HOLD, BookingStatus.CANCELLED] },
          ...(createdAtFilter ? { createdAt: createdAtFilter } : {}),
        },
        orderBy: { createdAt: "desc" },
        include: {
          hall: { select: { name: true } },
          payments: {
            where: { status: PaymentStatus.COMPLETED },
            select: { amount: true, status: true, paymentDate: true },
          },
        },
      });

      const createdBookingIds = createdBookingsRows.map((b) => b.id);
      const createdRefundsMap = await refundService.getRefundsByBookingIds(createdBookingIds);

      let createdGrossRevenue = 0;
      let createdPaid = 0;
      let createdWaived = 0;
      let createdRemaining = 0;
      let createdRefunded = 0;
      let createdConfirmedCount = 0;
      let createdHoldCount = 0;
      const mappedCreatedBookings: any[] = [];

      for (const b of createdBookingsRows) {
        const refunds = createdRefundsMap[b.id] || [];
        const fin = computeBookingFinancials({ ...b, refunds });
        createdPaid += fin.totalPaid;
        createdRefunded += fin.totalRefunded;
        if (b.status === BookingStatus.CONFIRMED) createdConfirmedCount += 1;
        if (b.status === BookingStatus.HOLD) createdHoldCount += 1;
        if (b.status === BookingStatus.CONFIRMED || b.status === BookingStatus.HOLD) {
          createdGrossRevenue += fin.totalBookingAmount;
          createdWaived += fin.waivedAmount;
          createdRemaining += fin.remainingBalance;
        }
        if (mappedCreatedBookings.length < 15) {
          mappedCreatedBookings.push({
            id: b.id,
            bookingNumber: b.bookingNumber,
            customerName: b.customerName,
            eventDate: b.eventDate,
            eventType: b.eventType,
            notes: b.notes,
            status: b.status,
            totalAmount: fin.totalBookingAmount,
            totalPaid: fin.totalPaid,
            advanceAmount: fin.totalPaid,
            waivedAmount: fin.waivedAmount,
            remainingAmount: fin.remainingBalance,
            createdAt: b.createdAt,
            hall: b.hall,
          });
        }
      }

      const createdActivity = {
        totalBookings: createdBookingsRows.length,
        confirmedBookings: createdConfirmedCount,
        holdBookings: createdHoldCount,
        totalBookingAmount: createdGrossRevenue,
        amountCollected: createdPaid,
        waivedAmount: createdWaived,
        remainingBalance: createdRemaining,
        totalRefunded: createdRefunded,
        netIncome: Math.max(0, createdPaid - createdRefunded),
        bookings: mappedCreatedBookings,
      };

      const monthlyChart = await this.getMonthlyRevenueChart(ownerId, dateRange);

      const recentBookings = await prisma.booking.findMany({
        where: baseBookingWhere,
        take: hasDateFilter ? 10 : 5,
        orderBy: { createdAt: "desc" },
        include: { hall: { select: { name: true } } },
      });

      const upcomingEventsRaw = await prisma.booking.findMany({
        where: {
          hall: { ownerId },
          eventDate: eventDateFilter || { gte: today },
          status: { in: [BookingStatus.HOLD, BookingStatus.CONFIRMED] },
          isDeleted: false,
        },
        take: hasDateFilter ? 15 : 5,
        orderBy: { eventDate: "asc" },
        include: { hall: { select: { name: true } } },
      });

      const overviewBookingIds = Array.from(
        new Set([
          ...mappedCreatedBookings.map((b) => b.id),
          ...recentBookings.map((b) => b.id),
          ...upcomingEventsRaw.map((b) => b.id),
        ])
      );
      const eventTypeLabelMap = await getEventTypeLabelsByBookingIds(overviewBookingIds);

      for (const cb of mappedCreatedBookings) {
        cb.eventType = (eventTypeLabelMap[cb.id] || cb.eventType) as any;
      }

      const upcomingEvents = upcomingEventsRaw.map((b) => ({
        ...b,
        eventType: eventTypeLabelMap[b.id] || b.eventType,
      }));

      const recentBookingsWithTypes = recentBookings.map((b) => ({
        ...b,
        eventType: eventTypeLabelMap[b.id] || b.eventType,
      }));

      return {
        role: Role.HALL_OWNER,
        myHallsCount,
        totalBookings,
        confirmedBookings,
        holdBookings,
        todayBookings,
        upcomingBookings,
        totalGrossRevenue,
        totalWaived,
        totalRevenue,
        advanceReceived,
        totalRefunded,
        pendingRefundAmount,
        netIncome,
        remainingPayments,
        monthlyIncome,
        cashActivity,
        createdActivity,
        monthlyChart,
        recentBookings: recentBookingsWithTypes,
        upcomingEvents,
      };
    }
  }

  async getMonthlyRevenueChart(
    ownerId?: string,
    dateRange?: { startDate?: string; endDate?: string }
  ) {
    const months: { label: string; displayLabel: string; yearMonth: string; isSelected: boolean }[] = [];
    const anchorInput = dateRange?.endDate || dateRange?.startDate;
    let anchorYear: number;
    let anchorMonthZero: number;

    if (anchorInput && /^\d{4}-\d{2}/.test(anchorInput)) {
      const [yStr, mStr] = anchorInput.split("-");
      anchorYear = Number(yStr);
      anchorMonthZero = Number(mStr) - 1;
    } else {
      const karachiParts = getKarachiDateParts();
      anchorYear = karachiParts.year;
      anchorMonthZero = karachiParts.month - 1;
    }

    const currentYearMonth = getKarachiYearMonth();
    const startMonthPrefix = dateRange?.startDate ? dateRange.startDate.slice(0, 7) : currentYearMonth;
    const endMonthPrefix = dateRange?.endDate ? dateRange.endDate.slice(0, 7) : startMonthPrefix;

    for (let i = 5; i >= 0; i--) {
      const d = new Date(anchorYear, anchorMonthZero - i, 1);
      const label = d.toLocaleString("en-US", { month: "short" });
      const shortYear = String(d.getFullYear()).slice(-2);
      const yearMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      const isSelected = Boolean(
        startMonthPrefix &&
          endMonthPrefix &&
          yearMonth >= startMonthPrefix &&
          yearMonth <= endMonthPrefix
      );
      const displayLabel = d.getMonth() === 0 || isSelected || i === 0 ? `${label} '${shortYear}` : label;
      months.push({ label, displayLabel, yearMonth, isSelected });
    }

    // Monthly income charts calculate ACTUAL received payments minus COMPLETED refunds (by date in Asia/Karachi)
    await refundService.ensureRefundSchema();
    const paymentWhere: any = {
      status: PaymentStatus.COMPLETED,
      booking: {
        isDeleted: false,
        status: { in: [BookingStatus.CONFIRMED, BookingStatus.HOLD, BookingStatus.CANCELLED] },
        ...(ownerId ? { hall: { ownerId } } : {}),
      },
    };

    const [payments, completedRefunds] = await Promise.all([
      prisma.payment.findMany({
        where: paymentWhere,
        select: {
          bookingId: true,
          amount: true,
          paymentDate: true,
        },
      }),
      refundService.getAllRefunds(
        {},
        {
          userId: ownerId || "ADMIN",
          role: ownerId ? Role.HALL_OWNER : Role.SUPER_ADMIN,
          status: OwnerStatus.APPROVED,
          email: "",
          name: "",
        }
      ),
    ]);

    const onlyCompletedRefunds = (completedRefunds?.refunds || []).filter(
      (r) => r.status === "COMPLETED"
    );

    return months.map((m) => {
      const monthPayments = payments.filter((p) => {
        const ym = getKarachiYearMonth(new Date(p.paymentDate));
        return ym === m.yearMonth;
      });
      const monthRefunds = onlyCompletedRefunds.filter((r) => {
        const ym = getKarachiYearMonth(new Date(r.refundDate));
        return ym === m.yearMonth;
      });
      const grossReceived = monthPayments.reduce((acc, p) => acc + Number(p.amount || 0), 0);
      const refundedAmt = monthRefunds.reduce((acc, r) => acc + Number(r.amount || 0), 0);
      const revenue = Math.max(0, grossReceived - refundedAmt);
      const uniqueBookingIds = new Set(monthPayments.map((p) => p.bookingId));
      return {
        month: m.displayLabel,
        shortMonth: m.label,
        yearMonth: m.yearMonth,
        revenue,
        grossReceived,
        refundedAmount: refundedAmt,
        bookings: uniqueBookingIds.size,
        bookingsCount: uniqueBookingIds.size,
        paymentsCount: monthPayments.length,
        isSelected: m.isSelected,
      };
    });
  }

  async getCommissionReports() {
    const confirmedBookings = await prisma.booking.findMany({
      where: { status: BookingStatus.CONFIRMED, isDeleted: false },
      include: {
        hall: {
          select: {
            id: true,
            name: true,
            owner: { select: { id: true, name: true, email: true } },
          },
        },
      },
    });

    let totalCommission = 0;
    let thisMonthCommission = 0;
    const karachiNow = getKarachiDateParts();
    const currentMonth = karachiNow.month;
    const currentYear = karachiNow.year;

    const hallCommissionMap: Record<
      string,
      {
        hallId: string;
        hallName: string;
        ownerName: string;
        confirmedBookings: number;
        totalRevenue: number;
        commissionEarned: number;
        totalCommission: number;
        bookingsCount: number;
      }
    > = {};

    const ownerCommissionMap: Record<
      string,
      { ownerName: string; email: string; totalCommission: number; bookingsCount: number }
    > = {};

    for (const b of confirmedBookings) {
      const comm = Number(b.commissionAmount);
      const rev = Number(b.totalAmount);
      totalCommission += comm;

      const bParts = getKarachiDateParts(new Date(b.createdAt));
      if (bParts.year === currentYear && bParts.month === currentMonth) {
        thisMonthCommission += comm;
      }

      // By Hall
      const hallId = b.hall.id;
      if (!hallCommissionMap[hallId]) {
        hallCommissionMap[hallId] = {
          hallId,
          hallName: b.hall.name,
          ownerName: b.hall.owner.name,
          confirmedBookings: 0,
          totalRevenue: 0,
          commissionEarned: 0,
          totalCommission: 0,
          bookingsCount: 0,
        };
      }
      hallCommissionMap[hallId].commissionEarned += comm;
      hallCommissionMap[hallId].totalCommission += comm;
      hallCommissionMap[hallId].totalRevenue += rev;
      hallCommissionMap[hallId].confirmedBookings += 1;
      hallCommissionMap[hallId].bookingsCount += 1;

      // By Owner
      const ownerId = b.hall.owner.id;
      if (!ownerCommissionMap[ownerId]) {
        ownerCommissionMap[ownerId] = {
          ownerName: b.hall.owner.name,
          email: b.hall.owner.email,
          totalCommission: 0,
          bookingsCount: 0,
        };
      }
      ownerCommissionMap[ownerId].totalCommission += comm;
      ownerCommissionMap[ownerId].bookingsCount += 1;
    }

    return {
      totalCommissionAllTime: totalCommission,
      totalCommissionEarned: totalCommission,
      thisMonthCommission,
      byHall: Object.values(hallCommissionMap),
      byOwner: Object.values(ownerCommissionMap),
    };
  }

  async getHallIncomeReport(user: AuthPayload, dateRange?: { startDate?: string; endDate?: string }) {
    const where: any = {};
    if (isOwnerOrStaff(user)) {
      where.ownerId = getEffectiveOwnerId(user);
    }

    const bookingWhere: any = {
      status: { in: [BookingStatus.CONFIRMED, BookingStatus.HOLD, BookingStatus.CANCELLED] },
      isDeleted: false,
    };
    if (dateRange?.startDate || dateRange?.endDate) {
      bookingWhere.eventDate = {
        ...(dateRange.startDate ? { gte: dateRange.startDate } : {}),
        ...(dateRange.endDate ? { lte: dateRange.endDate } : {}),
      };
    }

    const halls = await prisma.hall.findMany({
      where,
      include: {
        bookings: {
          where: bookingWhere,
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
        },
      },
    });

    const allBookingIds = halls.flatMap((h) => h.bookings.map((b) => b.id));
    const refundsMap = await refundService.getRefundsByBookingIds(allBookingIds);

    return halls.map((h) => {
      let grossRevenue = 0;
      let totalWaived = 0;
      let revenue = 0;
      let collected = 0;
      let totalRefunded = 0;
      let pending = 0;
      for (const b of h.bookings) {
        const fin = computeBookingFinancials({ ...b, refunds: refundsMap[b.id] || [] });
        collected += fin.totalPaid;
        totalRefunded += fin.totalRefunded;
        if (b.status === BookingStatus.CONFIRMED || b.status === BookingStatus.HOLD) {
          grossRevenue += fin.totalBookingAmount;
          totalWaived += fin.waivedAmount;
          revenue += fin.netAgreedRevenue;
          pending += fin.remainingBalance;
        }
      }
      const netIncome = Math.max(0, collected - totalRefunded);
      const activeBookings = h.bookings.filter(
        (b) => b.status === BookingStatus.CONFIRMED || b.status === BookingStatus.HOLD
      );
      return {
        hallId: h.id,
        hallName: h.name,
        city: h.city,
        totalBookings: activeBookings.length,
        confirmedBookings: activeBookings.filter((b) => b.status === BookingStatus.CONFIRMED).length,
        grossRevenue,
        totalWaived,
        totalRevenue: revenue,
        netAgreedRevenue: revenue,
        totalCollected: collected,
        collectedPayments: collected,
        totalRefunded,
        netIncome,
        pendingBalance: pending,
        remainingReceivable: pending,
      };
    });
  }

  /**
   * Monthly & Yearly Cashflow Reports strictly calculated by actual Payment.paymentDate
   * and completed Refund.refundDate in Asia/Karachi timezone.
   */
  async getPaymentDateSummaries(user: AuthPayload) {
    await refundService.ensureRefundSchema();
    const ownerFilter = isOwnerOrStaff(user) ? { hall: { ownerId: getEffectiveOwnerId(user) } } : {};

    const [payments, refundsRes] = await Promise.all([
      prisma.payment.findMany({
        where: {
          status: PaymentStatus.COMPLETED,
          booking: {
            isDeleted: false,
            status: { in: [BookingStatus.CONFIRMED, BookingStatus.HOLD, BookingStatus.CANCELLED] },
            ...ownerFilter,
          },
        },
        select: { amount: true, paymentDate: true },
      }),
      refundService.getAllRefunds({}, user),
    ]);

    const completedRefunds = (refundsRes?.refunds || []).filter((r) => r.status === "COMPLETED");

    const monthlyMap: Record<
      string,
      { period: string; received: number; refunded: number; netIncome: number; paymentsCount: number; refundsCount: number }
    > = {};
    const yearlyMap: Record<
      string,
      { period: string; received: number; refunded: number; netIncome: number; paymentsCount: number; refundsCount: number }
    > = {};

    for (const p of payments) {
      const ym = getKarachiYearMonth(new Date(p.paymentDate));
      const yr = ym.slice(0, 4);
      const amt = Number(p.amount || 0);

      if (!monthlyMap[ym]) {
        monthlyMap[ym] = { period: ym, received: 0, refunded: 0, netIncome: 0, paymentsCount: 0, refundsCount: 0 };
      }
      monthlyMap[ym].received += amt;
      monthlyMap[ym].paymentsCount += 1;

      if (!yearlyMap[yr]) {
        yearlyMap[yr] = { period: yr, received: 0, refunded: 0, netIncome: 0, paymentsCount: 0, refundsCount: 0 };
      }
      yearlyMap[yr].received += amt;
      yearlyMap[yr].paymentsCount += 1;
    }

    for (const r of completedRefunds) {
      const ym = getKarachiYearMonth(new Date(r.refundDate));
      const yr = ym.slice(0, 4);
      const amt = Number(r.amount || 0);

      if (!monthlyMap[ym]) {
        monthlyMap[ym] = { period: ym, received: 0, refunded: 0, netIncome: 0, paymentsCount: 0, refundsCount: 0 };
      }
      monthlyMap[ym].refunded += amt;
      monthlyMap[ym].refundsCount += 1;

      if (!yearlyMap[yr]) {
        yearlyMap[yr] = { period: yr, received: 0, refunded: 0, netIncome: 0, paymentsCount: 0, refundsCount: 0 };
      }
      yearlyMap[yr].refunded += amt;
      yearlyMap[yr].refundsCount += 1;
    }

    const finalize = (arr: typeof monthlyMap) =>
      Object.values(arr)
        .map((row) => ({ ...row, netIncome: Math.max(0, row.received - row.refunded) }))
        .sort((a, b) => b.period.localeCompare(a.period));

    return {
      monthlySummary: finalize(monthlyMap).slice(0, 12),
      yearlySummary: finalize(yearlyMap),
    };
  }
}

export const reportService = new ReportService();
