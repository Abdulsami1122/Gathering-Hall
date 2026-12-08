import crypto from "node:crypto";
import { prisma } from "../config/prisma.js";

function httpError(message: string, statusCode: number): Error {
  return Object.assign(new Error(message), { statusCode });
}

export type BillingCycle = "MONTHLY" | "YEARLY" | "ONE_TIME";

export interface PlanDto {
  id: string;
  name: string;
  billingCycle: BillingCycle;
  price: number;
  description: string | null;
  features: string[];
  isActive: boolean;
  isPopular: boolean;
  sortOrder: number;
  tagline: string | null;
  whatsappNumber: string | null;
  isCustomPrice: boolean;
  showTrial: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface PlanInput {
  name: string;
  billingCycle: BillingCycle;
  price: number;
  description?: string | null;
  features?: string[];
  isActive?: boolean;
  isPopular?: boolean;
  sortOrder?: number;
  tagline?: string | null;
  whatsappNumber?: string | null;
  isCustomPrice?: boolean;
  showTrial?: boolean;
}

const SELECT = `
  SELECT "id", "name", "billingCycle", "price"::float8 AS "price", "description",
         COALESCE("features", ARRAY[]::TEXT[]) AS "features", "isActive", "isPopular",
         "sortOrder", "tagline", "whatsappNumber",
         COALESCE("isCustomPrice", false) AS "isCustomPrice", COALESCE("showTrial", true) AS "showTrial",
         "createdAt", "updatedAt"
  FROM "subscription_plans"
`;

/** Subscription plans the Super Admin offers to hall owners (shown on the sign-in page). */
export class PlanService {
  private ready = false;

  private async ensureTable(): Promise<void> {
    if (this.ready) return;
    await prisma.$executeRawUnsafe(`
      CREATE TABLE IF NOT EXISTS "subscription_plans" (
        "id" TEXT NOT NULL PRIMARY KEY,
        "name" TEXT NOT NULL,
        "billingCycle" TEXT NOT NULL,
        "price" NUMERIC(14,2) NOT NULL,
        "description" TEXT,
        "features" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
        "isActive" BOOLEAN NOT NULL DEFAULT true,
        "isPopular" BOOLEAN NOT NULL DEFAULT false,
        "sortOrder" INTEGER NOT NULL DEFAULT 0,
        "createdAt" TIMESTAMP(3) NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC'),
        "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT (NOW() AT TIME ZONE 'UTC')
      )
    `);
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "subscription_plans"
      ADD COLUMN IF NOT EXISTS "tagline" TEXT,
      ADD COLUMN IF NOT EXISTS "whatsappNumber" TEXT,
      ADD COLUMN IF NOT EXISTS "isCustomPrice" BOOLEAN NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS "showTrial" BOOLEAN NOT NULL DEFAULT true
    `);
    // The database runs in local time; store UTC like Prisma does
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "subscription_plans"
      ALTER COLUMN "createdAt" SET DEFAULT (NOW() AT TIME ZONE 'UTC'),
      ALTER COLUMN "updatedAt" SET DEFAULT (NOW() AT TIME ZONE 'UTC')
    `);
    this.ready = true;
  }

  private clean(features?: string[]): string[] {
    return (features || []).map((f) => f.trim()).filter(Boolean).slice(0, 20);
  }

  async listPublic(): Promise<PlanDto[]> {
    await this.ensureTable();
    return prisma.$queryRawUnsafe<PlanDto[]>(
      `${SELECT} WHERE "isActive" = true ORDER BY "sortOrder" ASC, "price" ASC`
    );
  }

  async listAll(): Promise<PlanDto[]> {
    await this.ensureTable();
    return prisma.$queryRawUnsafe<PlanDto[]>(
      `${SELECT} ORDER BY "billingCycle" ASC, "sortOrder" ASC, "price" ASC`
    );
  }

  private async getOrThrow(id: string): Promise<PlanDto> {
    await this.ensureTable();
    const rows = await prisma.$queryRawUnsafe<PlanDto[]>(`${SELECT} WHERE "id" = $1`, id);
    if (!rows[0]) throw httpError("Plan not found.", 404);
    return rows[0];
  }

  async create(input: PlanInput, adminId: string): Promise<PlanDto> {
    await this.ensureTable();
    const id = crypto.randomUUID();
    const features = this.clean(input.features);
    await prisma.$executeRaw`
      INSERT INTO "subscription_plans"
        ("id", "name", "billingCycle", "price", "description", "features", "isActive", "isPopular", "sortOrder",
         "tagline", "whatsappNumber", "isCustomPrice", "showTrial")
      VALUES (
        ${id}, ${input.name.trim()}, ${input.billingCycle}, ${input.price},
        ${input.description?.trim() || null}, ${features}::TEXT[],
        ${input.isActive ?? true}, ${input.isPopular ?? false}, ${input.sortOrder ?? 0},
        ${input.tagline?.trim() || null}, ${input.whatsappNumber?.trim() || null},
        ${input.isCustomPrice ?? false}, ${input.showTrial ?? true}
      )
    `;
    await prisma.auditLog.create({
      data: { userId: adminId, action: "SUPERADMIN_CREATED_PLAN", details: { planId: id, name: input.name } },
    });
    return this.getOrThrow(id);
  }

  async update(id: string, input: Partial<PlanInput>, adminId: string): Promise<PlanDto> {
    const cur = await this.getOrThrow(id);
    const next = {
      name: input.name !== undefined ? input.name.trim() : cur.name,
      billingCycle: input.billingCycle ?? cur.billingCycle,
      price: input.price ?? cur.price,
      description:
        input.description !== undefined ? input.description?.trim() || null : cur.description,
      features: input.features !== undefined ? this.clean(input.features) : cur.features,
      isActive: input.isActive ?? cur.isActive,
      isPopular: input.isPopular ?? cur.isPopular,
      sortOrder: input.sortOrder ?? cur.sortOrder,
      tagline: input.tagline !== undefined ? input.tagline?.trim() || null : cur.tagline,
      whatsappNumber:
        input.whatsappNumber !== undefined ? input.whatsappNumber?.trim() || null : cur.whatsappNumber,
      isCustomPrice: input.isCustomPrice ?? cur.isCustomPrice,
      showTrial: input.showTrial ?? cur.showTrial,
    };
    await prisma.$executeRaw`
      UPDATE "subscription_plans"
      SET "name" = ${next.name}, "billingCycle" = ${next.billingCycle}, "price" = ${next.price},
          "description" = ${next.description}, "features" = ${next.features}::TEXT[],
          "isActive" = ${next.isActive}, "isPopular" = ${next.isPopular}, "sortOrder" = ${next.sortOrder},
          "tagline" = ${next.tagline}, "whatsappNumber" = ${next.whatsappNumber},
          "isCustomPrice" = ${next.isCustomPrice}, "showTrial" = ${next.showTrial},
          "updatedAt" = (NOW() AT TIME ZONE 'UTC')
      WHERE "id" = ${id}
    `;
    await prisma.auditLog.create({
      data: { userId: adminId, action: "SUPERADMIN_UPDATED_PLAN", details: { planId: id } },
    });
    return this.getOrThrow(id);
  }

  async remove(id: string, adminId: string): Promise<void> {
    await this.getOrThrow(id);
    await prisma.$executeRaw`DELETE FROM "subscription_plans" WHERE "id" = ${id}`;
    await prisma.auditLog.create({
      data: { userId: adminId, action: "SUPERADMIN_DELETED_PLAN", details: { planId: id } },
    });
  }
}

export const planService = new PlanService();
