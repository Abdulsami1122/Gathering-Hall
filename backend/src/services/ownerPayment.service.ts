import crypto from "node:crypto";
import { prisma } from "../config/prisma.js";
import { getHiddenOwnerIds } from "../utils/staffSchema.js";

function httpError(message: string, statusCode: number): Error {
  return Object.assign(new Error(message), { statusCode });
}

export interface OwnerPaymentDto {
  id: string;
  ownerId: string;
  ownerName: string;
  amount: number;
  paidOn: string; // YYYY-MM-DD
  note: string | null;
  createdAt: Date;
}

/**
 * Records of money that hall owners paid to the Super Admin (platform fees etc.).
 * The owner's name is stored with each record so the history survives if the owner is erased later.
 */
export class OwnerPaymentService {
  private tableReady = false;

  private async ensureTable(): Promise<void> {
    if (this.tableReady) return;
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "owner_payments" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "ownerId" TEXT NOT NULL,
        "ownerName" TEXT NOT NULL,
        "amount" NUMERIC(14,2) NOT NULL,
        "paidOn" DATE NOT NULL DEFAULT CURRENT_DATE,
        "note" TEXT,
        "createdBy" TEXT,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC')
      )
    `);
    await prisma.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "owner_payments_ownerId_idx" ON "owner_payments"("ownerId")`
    );
    await prisma.$executeRawUnsafe(
      `CREATE INDEX IF NOT EXISTS "owner_payments_paidOn_idx" ON "owner_payments"("paidOn")`
    );
    // The database runs in local time; store UTC like Prisma does
    await prisma.$executeRawUnsafe(
      `ALTER TABLE "owner_payments" ALTER COLUMN "createdAt" SET DEFAULT (NOW() AT TIME ZONE 'UTC')`
    );
    this.tableReady = true;
  }

  async create(
    input: { ownerId: string; amount: number; paidOn?: string; note?: string },
    adminId: string
  ): Promise<OwnerPaymentDto> {
    await this.ensureTable();

    const hidden = await getHiddenOwnerIds();
    const owner = await prisma.user.findFirst({
      where: {
        id: input.ownerId,
        role: "HALL_OWNER",
        ...(hidden.length > 0 ? { NOT: { id: { in: hidden } } } : {}),
      },
      select: { id: true, name: true },
    });
    if (!owner) throw httpError("Hall Owner not found.", 404);

    const id = crypto.randomUUID();
    const note = input.note?.trim() ? input.note.trim() : null;
    await prisma.$executeRaw`
      INSERT INTO "owner_payments" ("id", "ownerId", "ownerName", "amount", "paidOn", "note", "createdBy")
      VALUES (
        ${id}, ${owner.id}, ${owner.name}, ${input.amount},
        COALESCE(${input.paidOn ?? null}::date, CURRENT_DATE), ${note}, ${adminId}
      )
    `;

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: "SUPERADMIN_RECORDED_OWNER_PAYMENT",
        details: { ownerId: owner.id, amount: input.amount },
      },
    });

    const rows = await this.selectPayments(`WHERE "id" = '${id}'`);
    return rows[0];
  }

  // `where` is only ever built from server-generated UUIDs / fixed strings (never user text).
  private async selectPayments(where: string, limit = 500): Promise<OwnerPaymentDto[]> {
    return prisma.$queryRawUnsafe<OwnerPaymentDto[]>(`
      SELECT "id", "ownerId", "ownerName", "amount"::float8 AS "amount",
             to_char("paidOn", 'YYYY-MM-DD') AS "paidOn", "note", "createdAt"
      FROM "owner_payments"
      ${where}
      ORDER BY "paidOn" DESC, "createdAt" DESC
      LIMIT ${Math.min(Math.max(limit, 1), 1000)}
    `);
  }

  async list(params: { ownerId?: string; limit?: number }): Promise<OwnerPaymentDto[]> {
    await this.ensureTable();
    const where = params.ownerId
      ? `WHERE "ownerId" = '${params.ownerId.replace(/[^a-zA-Z0-9-]/g, "")}'`
      : "";
    return this.selectPayments(where, params.limit ?? 500);
  }

  async summary() {
    await this.ensureTable();
    const [totals] = await prisma.$queryRaw<
      { totalReceived: number; thisMonth: number; ownersPaid: number; paymentsCount: number }[]
    >`
      SELECT
        COALESCE(SUM("amount"), 0)::float8 AS "totalReceived",
        COALESCE(SUM("amount") FILTER (WHERE "paidOn" >= date_trunc('month', CURRENT_DATE)), 0)::float8 AS "thisMonth",
        COUNT(DISTINCT "ownerId")::int AS "ownersPaid",
        COUNT(*)::int AS "paymentsCount"
      FROM "owner_payments"
    `;

    const perOwner = await prisma.$queryRaw<
      { ownerId: string; ownerName: string; total: number; count: number; lastPaidOn: string }[]
    >`
      SELECT "ownerId",
             (ARRAY_AGG("ownerName" ORDER BY "createdAt" DESC))[1] AS "ownerName",
             SUM("amount")::float8 AS "total",
             COUNT(*)::int AS "count",
             to_char(MAX("paidOn"), 'YYYY-MM-DD') AS "lastPaidOn"
      FROM "owner_payments"
      GROUP BY "ownerId"
      ORDER BY SUM("amount") DESC
    `;

    return { ...totals, perOwner };
  }

  async remove(id: string, adminId: string): Promise<void> {
    await this.ensureTable();
    const deleted = await prisma.$executeRaw`DELETE FROM "owner_payments" WHERE "id" = ${id}`;
    if (!deleted) throw httpError("Payment record not found.", 404);
    await prisma.auditLog.create({
      data: { userId: adminId, action: "SUPERADMIN_DELETED_OWNER_PAYMENT", details: { paymentId: id } },
    });
  }
}

export const ownerPaymentService = new OwnerPaymentService();
