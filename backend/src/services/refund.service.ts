import crypto from "node:crypto";
import { PaymentStatus, Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { AuthPayload } from "../types/user.types.js";
import {
  getKarachiDateString,
  karachiEndOfDay,
  karachiStartOfDay,
  parseKarachiPaymentDate,
} from "../utils/karachiDate.js";
import { getEffectiveOwnerId, isOwnerOrStaff } from "../utils/permissions.js";

export interface RefundRecordRow {
  id: string;
  refundNumber: string;
  bookingId: string;
  amount: number;
  refundDate: Date;
  method: string;
  referenceNumber: string | null;
  reason: string;
  status: "PENDING" | "COMPLETED";
  processedBy: string;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
  bookingNumber?: string;
  customerName?: string;
  customerPhone?: string;
  eventDate?: string;
  hallName?: string;
  totalBookingAmount?: number;
  totalReceived?: number;
}

export class RefundService {
  private schemaInitialized = false;

  async ensureRefundSchema(): Promise<void> {
    if (this.schemaInitialized) return;

    await prisma.$executeRawUnsafe(`
      ALTER TABLE "bookings"
      ADD COLUMN IF NOT EXISTS "cancellationReason" TEXT,
      ADD COLUMN IF NOT EXISTS "cancelledAt" TIMESTAMP(3)
    `);

    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "refunds" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "refundNumber" TEXT NOT NULL UNIQUE,
        "bookingId" TEXT NOT NULL REFERENCES "bookings"("id") ON DELETE CASCADE,
        "amount" DECIMAL(12, 2) NOT NULL,
        "refundDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "method" TEXT NOT NULL DEFAULT 'CASH',
        "referenceNumber" TEXT,
        "reason" TEXT NOT NULL,
        "status" TEXT NOT NULL DEFAULT 'COMPLETED',
        "processedBy" TEXT NOT NULL,
        "notes" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
      )
    `);

    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "refunds_bookingId_idx" ON "refunds"("bookingId")
    `);
    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "refunds_status_idx" ON "refunds"("status")
    `);

    this.schemaInitialized = true;
  }

  private generateRefundNumber(): string {
    const dateStr = getKarachiDateString().replace(/-/g, "");
    const randomHex = Math.floor(1000 + Math.random() * 9000).toString();
    return `REF-${dateStr}-${randomHex}`;
  }

  async getRefundsByBookingIds(bookingIds: string[]): Promise<Record<string, RefundRecordRow[]>> {
    if (!bookingIds.length) return {};
    await this.ensureRefundSchema();

    const rows = await prisma.$queryRaw<any[]>`
      SELECT "id", "refundNumber", "bookingId", "amount", "refundDate", "method",
             "referenceNumber", "reason", "status", "processedBy", "notes", "createdAt", "updatedAt"
      FROM "refunds"
      WHERE "bookingId" IN (${Prisma.join(bookingIds)})
      ORDER BY "refundDate" DESC, "createdAt" DESC
    `;

    const grouped: Record<string, RefundRecordRow[]> = {};
    for (const r of rows) {
      const item: RefundRecordRow = {
        ...r,
        amount: Number(r.amount || 0),
        status: r.status === "PENDING" ? "PENDING" : "COMPLETED",
      };
      if (!grouped[r.bookingId]) grouped[r.bookingId] = [];
      grouped[r.bookingId].push(item);
    }
    return grouped;
  }

  async getCancellationMetaByBookingIds(
    bookingIds: string[]
  ): Promise<Record<string, { cancellationReason: string | null; cancelledAt: Date | null }>> {
    if (!bookingIds.length) return {};
    await this.ensureRefundSchema();

    const rows = await prisma.$queryRaw<any[]>`
      SELECT "id", "cancellationReason", "cancelledAt"
      FROM "bookings"
      WHERE "id" IN (${Prisma.join(bookingIds)})
    `;

    const map: Record<string, { cancellationReason: string | null; cancelledAt: Date | null }> = {};
    for (const r of rows) {
      map[r.id] = {
        cancellationReason: r.cancellationReason || null,
        cancelledAt: r.cancelledAt || null,
      };
    }
    return map;
  }

  async createRefund(
    data: {
      bookingId: string;
      amount: number;
      method?: string;
      refundDate?: Date | string | null;
      referenceNumber?: string | null;
      reason: string;
      status?: "PENDING" | "COMPLETED";
      notes?: string | null;
    },
    user: AuthPayload
  ): Promise<RefundRecordRow> {
    await this.ensureRefundSchema();

    const amount = Number(data.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error("Refund amount must be greater than zero.");
    }

    const cleanReason = (data.reason || "").trim();
    if (cleanReason.length < 2) {
      throw new Error("Cancellation / refund reason is required.");
    }

    const booking = await prisma.booking.findUnique({
      where: { id: data.bookingId },
      include: {
        hall: true,
        payments: { where: { status: PaymentStatus.COMPLETED } },
      },
    });

    if (!booking || booking.isDeleted) {
      throw new Error("Booking not found.");
    }

    if (isOwnerOrStaff(user) && booking.hall.ownerId !== getEffectiveOwnerId(user)) {
      throw new Error("Access denied: You do not own the hall for this booking.");
    }

    const originalReceived =
      booking.payments.length > 0
        ? booking.payments.reduce((acc, p) => acc + Number(p.amount || 0), 0)
        : Number(booking.advanceAmount || 0);

    const existingRows = await prisma.$queryRaw<any[]>`
      SELECT "amount", "status" FROM "refunds" WHERE "bookingId" = ${data.bookingId}
    `;
    const completedRefunds = existingRows
      .filter((r) => r.status === "COMPLETED")
      .reduce((acc, r) => acc + Number(r.amount || 0), 0);
    const pendingRefunds = existingRows
      .filter((r) => r.status === "PENDING")
      .reduce((acc, r) => acc + Number(r.amount || 0), 0);

    const availableRefundable = Math.max(0, originalReceived - completedRefunds - pendingRefunds);

    if (amount > availableRefundable) {
      throw new Error(
        `Refund rejected: Requested PKR ${amount.toLocaleString()} exceeds available refundable balance of PKR ${availableRefundable.toLocaleString()} (Received: PKR ${originalReceived.toLocaleString()}, Already Refunded/Pending: PKR ${(completedRefunds + pendingRefunds).toLocaleString()}).`
      );
    }

    const refundId = crypto.randomUUID();
    const refundNumber = this.generateRefundNumber();
    const parsedDate = parseKarachiPaymentDate(data.refundDate);
    const refundStatus: "PENDING" | "COMPLETED" = data.status === "PENDING" ? "PENDING" : "COMPLETED";
    const method = (data.method || "CASH").toUpperCase();
    const refNo = data.referenceNumber?.trim() || null;
    const notes = data.notes?.trim() || null;

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        INSERT INTO "refunds" (
          "id", "refundNumber", "bookingId", "amount", "refundDate", "method",
          "referenceNumber", "reason", "status", "processedBy", "notes", "createdAt", "updatedAt"
        )
        VALUES (
          ${refundId},
          ${refundNumber},
          ${data.bookingId},
          ${amount},
          ${parsedDate},
          ${method},
          ${refNo},
          ${cleanReason},
          ${refundStatus},
          ${user.name || user.userId},
          ${notes},
          NOW(),
          NOW()
        )
      `;

      const nextCompleted = completedRefunds + (refundStatus === "COMPLETED" ? amount : 0);
      const netRetained = Math.max(0, originalReceived - nextCompleted);

      await tx.bookingHistory.create({
        data: {
          bookingId: data.bookingId,
          action: refundStatus === "PENDING" ? "REFUND_PENDING" : "REFUND_RECORDED",
          performedBy: user.name || user.userId,
          notes: `${refundStatus === "PENDING" ? "Pending refund" : "Refund"} of PKR ${amount.toLocaleString()} via ${method}${refNo ? ` (Ref: ${refNo})` : ""}. Reason: ${cleanReason}. Net retained: PKR ${netRetained.toLocaleString()}.`,
        },
      });

      await tx.auditLog.create({
        data: {
          userId: user.userId,
          action: refundStatus === "PENDING" ? "REFUND_PENDING" : "REFUND_RECORDED",
          details: {
            refundId,
            refundNumber,
            bookingId: data.bookingId,
            amount,
            method,
            status: refundStatus,
            reason: cleanReason,
          },
        },
      });
    });

    const created = await prisma.$queryRaw<any[]>`
      SELECT "id", "refundNumber", "bookingId", "amount", "refundDate", "method",
             "referenceNumber", "reason", "status", "processedBy", "notes", "createdAt", "updatedAt"
      FROM "refunds"
      WHERE "id" = ${refundId}
      LIMIT 1
    `;

    return {
      ...created[0],
      amount: Number(created[0].amount || 0),
    };
  }

  async completeRefund(
    refundId: string,
    data: { refundDate?: Date | string | null; referenceNumber?: string | null },
    user: AuthPayload
  ): Promise<RefundRecordRow> {
    await this.ensureRefundSchema();

    const rows = await prisma.$queryRaw<any[]>`
      SELECT r.*, b."hallId", h."ownerId"
      FROM "refunds" r
      JOIN "bookings" b ON b."id" = r."bookingId"
      JOIN "halls" h ON h."id" = b."hallId"
      WHERE r."id" = ${refundId}
      LIMIT 1
    `;

    if (rows.length === 0) {
      throw new Error("Refund record not found.");
    }

    const row = rows[0];
    if (isOwnerOrStaff(user) && row.ownerId !== getEffectiveOwnerId(user)) {
      throw new Error("Access denied.");
    }

    if (row.status === "COMPLETED") {
      throw new Error("This refund is already marked as Completed.");
    }

    const parsedDate = data.refundDate ? parseKarachiPaymentDate(data.refundDate) : new Date();
    const nextRef = data.referenceNumber !== undefined ? data.referenceNumber?.trim() || null : row.referenceNumber;

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`
        UPDATE "refunds"
        SET "status" = 'COMPLETED',
            "refundDate" = ${parsedDate},
            "referenceNumber" = ${nextRef},
            "updatedAt" = NOW()
        WHERE "id" = ${refundId}
      `;

      await tx.bookingHistory.create({
        data: {
          bookingId: row.bookingId,
          action: "REFUND_COMPLETED",
          performedBy: user.name || user.userId,
          notes: `Pending refund ${row.refundNumber} of PKR ${Number(row.amount).toLocaleString()} marked COMPLETED.`,
        },
      });
    });

    const updated = await prisma.$queryRaw<any[]>`
      SELECT "id", "refundNumber", "bookingId", "amount", "refundDate", "method",
             "referenceNumber", "reason", "status", "processedBy", "notes", "createdAt", "updatedAt"
      FROM "refunds"
      WHERE "id" = ${refundId}
      LIMIT 1
    `;

    return {
      ...updated[0],
      amount: Number(updated[0].amount || 0),
    };
  }

  async getAllRefunds(
    params: { bookingId?: string; startDate?: string; endDate?: string },
    user: AuthPayload
  ) {
    await this.ensureRefundSchema();

    const conditions: Prisma.Sql[] = [Prisma.sql`b."isDeleted" = false`];
    if (isOwnerOrStaff(user)) {
      conditions.push(Prisma.sql`h."ownerId" = ${getEffectiveOwnerId(user)}`);
    }
    if (params.bookingId) {
      conditions.push(Prisma.sql`r."bookingId" = ${params.bookingId}`);
    }
    if (params.startDate) {
      const start = karachiStartOfDay(params.startDate);
      if (start) conditions.push(Prisma.sql`r."refundDate" >= ${start}`);
    }
    if (params.endDate) {
      const end = karachiEndOfDay(params.endDate);
      if (end) conditions.push(Prisma.sql`r."refundDate" <= ${end}`);
    }

    const whereClause = Prisma.sql`WHERE ${Prisma.join(conditions, " AND ")}`;

    const rows = await prisma.$queryRaw<any[]>`
      SELECT r."id", r."refundNumber", r."bookingId", r."amount", r."refundDate", r."method",
             r."referenceNumber", r."reason", r."status", r."processedBy", r."notes", r."createdAt", r."updatedAt",
             b."bookingNumber", b."customerName", b."customerPhone", b."eventDate",
             b."totalAmount" AS "totalBookingAmount", b."advanceAmount" AS "totalReceived",
             h."name" AS "hallName"
      FROM "refunds" r
      JOIN "bookings" b ON b."id" = r."bookingId"
      JOIN "halls" h ON h."id" = b."hallId"
      ${whereClause}
      ORDER BY r."refundDate" DESC, r."createdAt" DESC
    `;

    const refunds: RefundRecordRow[] = rows.map((r) => ({
      ...r,
      amount: Number(r.amount || 0),
      totalBookingAmount: Number(r.totalBookingAmount || 0),
      totalReceived: Number(r.totalReceived || 0),
      status: r.status === "PENDING" ? "PENDING" : "COMPLETED",
    }));

    const totalRefundedCompleted = refunds
      .filter((r) => r.status === "COMPLETED")
      .reduce((acc, r) => acc + r.amount, 0);
    const totalRefundedPending = refunds
      .filter((r) => r.status === "PENDING")
      .reduce((acc, r) => acc + r.amount, 0);

    return {
      refunds,
      totals: {
        totalRefundedCompleted,
        totalRefundedPending,
        refundsCount: refunds.length,
      },
    };
  }
}

export const refundService = new RefundService();
