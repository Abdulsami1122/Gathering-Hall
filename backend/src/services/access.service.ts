import { prisma } from "../config/prisma.js";
import { ensureStaffSchema } from "../utils/staffSchema.js";

/** Length of the one-time free trial. */
export const TRIAL_DAYS = 7;

export type TrialStatus = "NOT_STARTED" | "ACTIVE" | "EXPIRED";

export interface AccessInfo {
  trialStartedAt: Date | null;
  trialEndsAt: Date | null;
  /** Worked out by the database clock on every call, never stored (so it cannot go stale). */
  trialStatus: TrialStatus;
  /** Whole days left, counting the current day: 7 on day 1 ... 1 on day 7. null when not active. */
  trialDaysLeft: number | null;
  isLifetimeAccess: boolean;
  lifetimeGrantedAt: Date | null;
  lifetimeGrantedBy: string | null;
  lifetimeNotes: string | null;
  /** Trial expired and no lifetime access: read-only. */
  accessRestricted: boolean;
}

interface AccessRow {
  trialStartedAt: Date | null;
  trialEndsAt: Date | null;
  isLifetimeAccess: boolean;
  lifetimeGrantedAt: Date | null;
  lifetimeGrantedBy: string | null;
  lifetimeNotes: string | null;
  expired: boolean | null;
  daysLeft: number | null;
}

function toInfo(r: AccessRow): AccessInfo {
  const trialStatus: TrialStatus = !r.trialEndsAt ? "NOT_STARTED" : r.expired ? "EXPIRED" : "ACTIVE";
  return {
    trialStartedAt: r.trialStartedAt,
    trialEndsAt: r.trialEndsAt,
    trialStatus,
    trialDaysLeft: trialStatus === "ACTIVE" ? Math.max(1, Number(r.daysLeft ?? 1)) : null,
    isLifetimeAccess: Boolean(r.isLifetimeAccess),
    lifetimeGrantedAt: r.lifetimeGrantedAt,
    lifetimeGrantedBy: r.lifetimeGrantedBy,
    lifetimeNotes: r.lifetimeNotes,
    accessRestricted: !r.isLifetimeAccess && trialStatus === "EXPIRED",
  };
}

const EMPTY: AccessInfo = {
  trialStartedAt: null,
  trialEndsAt: null,
  trialStatus: "NOT_STARTED",
  trialDaysLeft: null,
  isLifetimeAccess: false,
  lifetimeGrantedAt: null,
  lifetimeGrantedBy: null,
  lifetimeNotes: null,
  accessRestricted: false,
};

export class AccessService {
  /** Access state of one hall owner (pass the owner's id; for staff pass their owner's id). */
  async getAccessInfo(ownerId: string): Promise<AccessInfo> {
    await ensureStaffSchema();
    const rows = await prisma.$queryRaw<AccessRow[]>`
      SELECT "trialStartedAt", "trialEndsAt",
             COALESCE("isLifetimeAccess", false) AS "isLifetimeAccess",
             "lifetimeGrantedAt", "lifetimeGrantedBy", "lifetimeNotes",
             ("trialEndsAt" IS NOT NULL AND "trialEndsAt" <= (NOW() AT TIME ZONE 'UTC')) AS "expired",
             CEIL(EXTRACT(EPOCH FROM ("trialEndsAt" - (NOW() AT TIME ZONE 'UTC'))) / 86400)::int AS "daysLeft"
      FROM "users"
      WHERE id = ${ownerId}
      LIMIT 1
    `;
    return rows[0] ? toInfo(rows[0]) : EMPTY;
  }

  /** Access state for many owners at once (Super Admin lists). */
  async getAccessMap(ownerIds: string[]): Promise<Map<string, AccessInfo>> {
    const map = new Map<string, AccessInfo>();
    if (ownerIds.length === 0) return map;
    await ensureStaffSchema();
    const rows = await prisma.$queryRaw<(AccessRow & { id: string })[]>`
      SELECT id, "trialStartedAt", "trialEndsAt",
             COALESCE("isLifetimeAccess", false) AS "isLifetimeAccess",
             "lifetimeGrantedAt", "lifetimeGrantedBy", "lifetimeNotes",
             ("trialEndsAt" IS NOT NULL AND "trialEndsAt" <= (NOW() AT TIME ZONE 'UTC')) AS "expired",
             CEIL(EXTRACT(EPOCH FROM ("trialEndsAt" - (NOW() AT TIME ZONE 'UTC'))) / 86400)::int AS "daysLeft"
      FROM "users"
      WHERE id = ANY(${ownerIds}::text[])
    `;
    for (const r of rows) map.set(r.id, toInfo(r));
    return map;
  }

  /**
   * Starts the 7-day trial the FIRST time a hall owner signs in. One atomic statement: it only
   * matches an owner who has never had a trial and has no lifetime access, so signing in again,
   * refreshing or restarting the server can never restart it.
   * Returns the new dates when the trial was started by this call, otherwise null.
   */
  async startTrialOnFirstLogin(
    ownerId: string
  ): Promise<{ trialStartedAt: Date; trialEndsAt: Date } | null> {
    await ensureStaffSchema();
    const rows = await prisma.$queryRaw<{ trialStartedAt: Date; trialEndsAt: Date }[]>`
      UPDATE "users"
      SET "trialStartedAt" = (NOW() AT TIME ZONE 'UTC'),
          "trialEndsAt" = (NOW() AT TIME ZONE 'UTC') + (${TRIAL_DAYS} * INTERVAL '1 day')
      WHERE id = ${ownerId}
        AND role = 'HALL_OWNER'::"Role"
        AND COALESCE("isStaff", false) = false
        AND "trialStartedAt" IS NULL
        AND "trialEndsAt" IS NULL
        AND COALESCE("isLifetimeAccess", false) = false
      RETURNING "trialStartedAt", "trialEndsAt"
    `;
    return rows[0] ?? null;
  }

  /**
   * Super Admin: turn Lifetime / All-Time Access on or off for one owner.
   * Trial dates are never touched, so turning it off returns an expired owner to read-only
   * and turning it on never restarts a trial.
   */
  async setLifetimeAccess(
    ownerId: string,
    enabled: boolean,
    adminId: string,
    notes?: string | null
  ): Promise<AccessInfo> {
    await ensureStaffSchema();
    const cleanNotes = notes?.trim() ? notes.trim().slice(0, 500) : null;
    if (enabled) {
      await prisma.$executeRaw`
        UPDATE "users"
        SET "isLifetimeAccess" = true,
            "lifetimeGrantedAt" = (NOW() AT TIME ZONE 'UTC'),
            "lifetimeGrantedBy" = ${adminId},
            "lifetimeNotes" = ${cleanNotes},
            "updatedAt" = (NOW() AT TIME ZONE 'UTC')
        WHERE id = ${ownerId}
      `;
    } else {
      // The grant details stay on record (who/when/payment reference); only the access flag turns off.
      await prisma.$executeRaw`
        UPDATE "users"
        SET "isLifetimeAccess" = false, "updatedAt" = (NOW() AT TIME ZONE 'UTC')
        WHERE id = ${ownerId}
      `;
    }
    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: enabled ? "SUPERADMIN_GRANTED_LIFETIME_ACCESS" : "SUPERADMIN_REVOKED_LIFETIME_ACCESS",
        details: { ownerId, notes: cleanNotes },
      },
    });
    // Sessions are not touched: the next request re-reads access from the database.
    return this.getAccessInfo(ownerId);
  }
}

export const accessService = new AccessService();
