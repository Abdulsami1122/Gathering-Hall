import { prisma } from "../config/prisma.js";
import { BookingStatus, PaymentStatus, Role, OwnerStatus } from "@prisma/client";
import { AuthPayload } from "../types/user.types.js";
import { computeBookingFinancials } from "../utils/financials.js";

export class ReportService {
  async getOverview(user: AuthPayload, dateRange?: { startDate?: string; endDate?: string }) {
    const today = new Date().toISOString().slice(0, 10);
    const currentYear = new Date().getFullYear();
    const currentMonthPrefix = new Date().toISOString().slice(0, 7); // "YYYY-MM"
    const hasDateFilter = Boolean(dateRange?.startDate || dateRange?.endDate);
    const eventDateFilter: any = hasDateFilter
      ? {
          ...(dateRange?.startDate ? { gte: dateRange.startDate } : {}),
          ...(dateRange?.endDate ? { lte: dateRange.endDate } : {}),
        }
      : undefined;

    if (user.role === Role.SUPER_ADMIN) {
      // SUPER ADMIN GLOBAL OVERVIEW
      const [
        totalHalls,
        approvedHalls,
        pendingHalls,
        totalOwners,
        approvedOwners,
        pendingOwners,
        totalBookings,
        confirmedBookings,
        holdBookings,
        bookingsThisMonth,
      ] = await Promise.all([
        prisma.hall.count(),
        prisma.hall.count({ where: { status: "APPROVED" } }),
        prisma.hall.count({ where: { status: "PENDING" } }),
        prisma.user.count({ where: { role: Role.HALL_OWNER } }),
        prisma.user.count({ where: { role: Role.HALL_OWNER, status: OwnerStatus.APPROVED } }),
        prisma.user.count({ where: { role: Role.HALL_OWNER, status: OwnerStatus.PENDING } }),
        prisma.booking.count({ where: { isDeleted: false } }),
        prisma.booking.count({ where: { status: BookingStatus.CONFIRMED, isDeleted: false } }),
        prisma.booking.count({ where: { status: BookingStatus.HOLD, isDeleted: false } }),
        prisma.booking.count({ where: { eventDate: { startsWith: currentMonthPrefix }, isDeleted: false } }),
      ]);

      // Financials
      const allConfirmedBookings = await prisma.booking.findMany({
        where: { status: BookingStatus.CONFIRMED, isDeleted: false },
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
        where: { isDeleted: false },
        take: 5,
        orderBy: { createdAt: "desc" },
        include: {
          hall: { select: { name: true } },
        },
      });

      // Recent 5 registered owners
      const recentOwners = await prisma.user.findMany({
        where: { role: Role.HALL_OWNER },
        take: 5,
        orderBy: { createdAt: "desc" },
        select: { id: true, name: true, email: true, phone: true, status: true, createdAt: true },
      });

      return {
        role: Role.SUPER_ADMIN,
        totalHalls,
        approvedHalls,
        pendingHalls,
        totalOwners,
        approvedOwners,
        pendingOwners,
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
      // HALL OWNER DASHBOARD OVERVIEW (Strictly Own Data)
      const ownerId = user.userId;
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
          status: { in: [BookingStatus.CONFIRMED, BookingStatus.HOLD] },
        },
        select: {
          totalAmount: true,
          advanceAmount: true,
          waivedAmount: true,
          remainingAmount: true,
          status: true,
          eventDate: true,
          payments: {
            where: { status: PaymentStatus.COMPLETED },
            select: { amount: true, status: true },
          },
        },
      });

      let totalGrossRevenue = 0;
      let totalWaived = 0;
      let totalRevenue = 0;
      let advanceReceived = 0;
      let remainingPayments = 0;
      let monthlyIncome = 0;

      for (const b of ownerBookings) {
        const fin = computeBookingFinancials(b);
        totalGrossRevenue += fin.totalBookingAmount;
        totalWaived += fin.waivedAmount;
        totalRevenue += fin.netAgreedRevenue;
        advanceReceived += fin.totalPaid;
        remainingPayments += fin.remainingBalance;
        if (b.eventDate.startsWith(currentMonthPrefix)) {
          monthlyIncome += fin.totalPaid;
        }
      }

      const monthlyChart = await this.getMonthlyRevenueChart(ownerId, dateRange);

      const recentBookings = await prisma.booking.findMany({
        where: baseBookingWhere,
        take: hasDateFilter ? 10 : 5,
        orderBy: { createdAt: "desc" },
        include: { hall: { select: { name: true } } },
      });

      const upcomingEvents = await prisma.booking.findMany({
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
        remainingPayments,
        monthlyIncome,
        monthlyChart,
        recentBookings,
        upcomingEvents,
      };
    }
  }

  private async getMonthlyRevenueChart(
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
      const now = new Date();
      anchorYear = now.getFullYear();
      anchorMonthZero = now.getMonth();
    }

    const startMonthPrefix = dateRange?.startDate ? dateRange.startDate.slice(0, 7) : null;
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

    // Monthly income charts calculate ACTUAL received payments only (never waived or unpaid amounts)
    const paymentWhere: any = {
      status: PaymentStatus.COMPLETED,
      booking: {
        isDeleted: false,
        status: { in: [BookingStatus.CONFIRMED, BookingStatus.HOLD] },
        ...(ownerId ? { hall: { ownerId } } : {}),
      },
    };

    const payments = await prisma.payment.findMany({
      where: paymentWhere,
      select: {
        bookingId: true,
        amount: true,
        paymentDate: true,
      },
    });

    return months.map((m) => {
      const monthPayments = payments.filter((p) => {
        const pd = new Date(p.paymentDate);
        const ym = `${pd.getFullYear()}-${String(pd.getMonth() + 1).padStart(2, "0")}`;
        return ym === m.yearMonth;
      });
      const revenue = monthPayments.reduce((acc, p) => acc + Number(p.amount || 0), 0);
      const uniqueBookingIds = new Set(monthPayments.map((p) => p.bookingId));
      return {
        month: m.displayLabel,
        shortMonth: m.label,
        yearMonth: m.yearMonth,
        revenue,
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
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();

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

      const bDate = new Date(b.createdAt);
      if (bDate.getFullYear() === currentYear && bDate.getMonth() === currentMonth) {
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
    if (user.role === Role.HALL_OWNER) {
      where.ownerId = user.userId;
    }

    const bookingWhere: any = {
      status: { in: [BookingStatus.CONFIRMED, BookingStatus.HOLD] },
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

    return halls.map((h) => {
      let grossRevenue = 0;
      let totalWaived = 0;
      let revenue = 0;
      let collected = 0;
      let pending = 0;
      for (const b of h.bookings) {
        const fin = computeBookingFinancials(b);
        grossRevenue += fin.totalBookingAmount;
        totalWaived += fin.waivedAmount;
        revenue += fin.netAgreedRevenue;
        collected += fin.totalPaid;
        pending += fin.remainingBalance;
      }
      return {
        hallId: h.id,
        hallName: h.name,
        city: h.city,
        totalBookings: h.bookings.length,
        confirmedBookings: h.bookings.filter((b) => b.status === BookingStatus.CONFIRMED).length,
        grossRevenue,
        totalWaived,
        totalRevenue: revenue,
        netAgreedRevenue: revenue,
        totalCollected: collected,
        collectedPayments: collected,
        pendingBalance: pending,
        remainingReceivable: pending,
      };
    });
  }
}

export const reportService = new ReportService();
