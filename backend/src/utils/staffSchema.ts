import { prisma } from "../config/prisma.js";
import { AppRole, OwnerStatus } from "../types/user.types.js";
import { ALL_STAFF_PERMISSIONS, sanitizePermissions } from "./permissions.js";

let staffSchemaReady = false;
let staffSchemaPromise: Promise<void> | null = null;

export interface UserStaffMetaRow {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  role: string;
  status: OwnerStatus;
  isStaff: boolean;
  ownerId: string | null;
  permissions: string[];
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export async function ensureStaffSchema(): Promise<void> {
  if (staffSchemaReady) return;
  if (staffSchemaPromise) return staffSchemaPromise;

  staffSchemaPromise = (async () => {
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "users"
      ADD COLUMN IF NOT EXISTS "isStaff" BOOLEAN NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS "ownerId" TEXT REFERENCES "users"("id") ON DELETE CASCADE,
      ADD COLUMN IF NOT EXISTS "permissions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
      ADD COLUMN IF NOT EXISTS "isActive" BOOLEAN NOT NULL DEFAULT true
    `);

    // Soft-delete support for hall owners (Super Admin recycle bin)
    await prisma.$executeRawUnsafe(`
      ALTER TABLE "users"
      ADD COLUMN IF NOT EXISTS "deletedAt" TIMESTAMP(3),
      ADD COLUMN IF NOT EXISTS "trialStartedAt" TIMESTAMP(3),
      ADD COLUMN IF NOT EXISTS "trialEndsAt" TIMESTAMP(3),
      ADD COLUMN IF NOT EXISTS "isLifetimeAccess" BOOLEAN NOT NULL DEFAULT false,
      ADD COLUMN IF NOT EXISTS "lifetimeGrantedAt" TIMESTAMP(3),
      ADD COLUMN IF NOT EXISTS "lifetimeGrantedBy" TEXT,
      ADD COLUMN IF NOT EXISTS "lifetimeNotes" TEXT,
      ADD COLUMN IF NOT EXISTS "trialReminderSentAt" TIMESTAMP(3),
      ADD COLUMN IF NOT EXISTS "trialExpiredSentAt" TIMESTAMP(3),
      ADD COLUMN IF NOT EXISTS "deletedPrevStatus" TEXT
    `);

    // A trial that already has an end date started exactly 7 days before it ends (idempotent)
    await prisma.$executeRawUnsafe(`
      UPDATE "users" SET "trialStartedAt" = "trialEndsAt" - INTERVAL '7 days'
      WHERE "trialEndsAt" IS NOT NULL AND "trialStartedAt" IS NULL
    `);

    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "users_ownerId_idx" ON "users"("ownerId")
    `);

    await prisma.$executeRawUnsafe(`
      CREATE INDEX IF NOT EXISTS "users_isStaff_idx" ON "users"("isStaff")
    `);

    staffSchemaReady = true;
  })();

  try {
    await staffSchemaPromise;
  } catch (err) {
    staffSchemaPromise = null;
    throw err;
  }
}

export async function getUserStaffMeta(userId: string): Promise<UserStaffMetaRow | null> {
  await ensureStaffSchema();
  const rows = await prisma.$queryRaw<UserStaffMetaRow[]>`
    SELECT
      id,
      name,
      email,
      phone,
      role::text AS role,
      status::text AS status,
      COALESCE("isStaff", false) AS "isStaff",
      "ownerId",
      COALESCE("permissions", ARRAY[]::TEXT[]) AS "permissions",
      COALESCE("isActive", true) AS "isActive",
      "createdAt",
      "updatedAt"
    FROM "users"
    WHERE id = ${userId}
    LIMIT 1
  `;
  return rows[0] || null;
}

export async function getStaffUserIds(): Promise<string[]> {
  await ensureStaffSchema();
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM "users" WHERE COALESCE("isStaff", false) = true
  `;
  return rows.map((r) => r.id);
}

export async function getDeletedOwnerIds(): Promise<string[]> {
  await ensureStaffSchema();
  const rows = await prisma.$queryRaw<{ id: string }[]>`
    SELECT id FROM "users" WHERE "deletedAt" IS NOT NULL
  `;
  return rows.map((r) => r.id);
}

/** Staff accounts + owners in the recycle bin: never shown in normal owner lists or counts. */
export async function getHiddenOwnerIds(): Promise<string[]> {
  const [staff, deleted] = await Promise.all([getStaffUserIds(), getDeletedOwnerIds()]);
  return [...staff, ...deleted];
}

export function resolveEffectiveRoleAndPerms(meta: {
  role: string;
  isStaff?: boolean;
  ownerId?: string | null;
  permissions?: string[] | null;
}): {
  effectiveRole: AppRole;
  effectivePermissions: string[];
  ownerId: string | null;
} {
  if (meta.role === "SUPER_ADMIN") {
    return {
      effectiveRole: "SUPER_ADMIN",
      effectivePermissions: ALL_STAFF_PERMISSIONS,
      ownerId: null,
    };
  }
  if (meta.isStaff) {
    return {
      effectiveRole: "STAFF",
      effectivePermissions: sanitizePermissions(meta.permissions),
      ownerId: meta.ownerId || null,
    };
  }
  return {
    effectiveRole: "HALL_OWNER",
    effectivePermissions: ALL_STAFF_PERMISSIONS,
    ownerId: null,
  };
}
