import { prisma } from "../config/prisma.js";
import { hashPassword } from "../utils/password.js";
import { Role, OwnerStatus, Prisma } from "@prisma/client";
import { settingsService } from "./settings.service.js";
import { accessService, AccessInfo, TRIAL_DAYS } from "./access.service.js";
import { ensureStaffSchema, getHiddenOwnerIds } from "../utils/staffSchema.js";

function httpError(message: string, statusCode: number): Error {
  return Object.assign(new Error(message), { statusCode });
}

/** An owner counts as a "new sign-up" for this long after registering. */
export const NEW_SIGNUP_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
/** An owner counts as "recently active" if they logged in within this window. */
export const ACTIVE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

export class OwnerService {
  private async getLastLoginMap(ownerIds: string[]): Promise<Map<string, Date>> {
    const map = new Map<string, Date>();
    if (ownerIds.length === 0) return map;
    const rows = await prisma.auditLog.groupBy({
      by: ["userId"],
      where: { userId: { in: ownerIds }, action: "USER_LOGIN" },
      _max: { createdAt: true },
    });
    for (const r of rows) {
      if (r.userId && r._max.createdAt) map.set(r.userId, r._max.createdAt);
    }
    return map;
  }

  /** Counts for the Super Admin "Owner Access" section. */
  async getAccessSummary() {
    const staffIds = await getHiddenOwnerIds();
    const base: Prisma.UserWhereInput = {
      role: Role.HALL_OWNER,
      ...(staffIds.length > 0 ? { id: { notIn: staffIds } } : {}),
    };
    const newSince = new Date(Date.now() - NEW_SIGNUP_WINDOW_MS);
    const activeSince = new Date(Date.now() - ACTIVE_WINDOW_MS);

    const [total, active, blocked, newSignups, owners] = await Promise.all([
      prisma.user.count({ where: base }),
      prisma.user.count({ where: { ...base, status: OwnerStatus.APPROVED } }),
      prisma.user.count({ where: { ...base, status: OwnerStatus.BLOCKED } }),
      prisma.user.count({ where: { ...base, createdAt: { gte: newSince } } }),
      prisma.user.findMany({ where: base, select: { id: true, status: true } }),
    ]);

    const lastLogins = await this.getLastLoginMap(owners.map((o) => o.id));
    let recentlyActive = 0;
    for (const o of owners) {
      const last = lastLogins.get(o.id);
      if (o.status === OwnerStatus.APPROVED && last && last >= activeSince) recentlyActive++;
    }

    return {
      total,
      active,
      blocked,
      other: Math.max(0, total - active - blocked),
      newSignups,
      recentlyActive,
      inactive: Math.max(0, active - recentlyActive),
    };
  }

  /** Trial / subscription fields shown in the Super Admin owner lists. */
  private accessView(a?: AccessInfo) {
    return {
      trialStartedAt: a?.trialStartedAt ?? null,
      trialEndsAt: a?.trialEndsAt ?? null,
      trialStatus: a?.trialStatus ?? "NOT_STARTED",
      trialDaysLeft: a?.trialDaysLeft ?? null,
      trialDurationDays: TRIAL_DAYS,
      isLifetimeAccess: a?.isLifetimeAccess ?? false,
      subscriptionStatus: a?.isLifetimeAccess ? "ACTIVATED" : "NOT_ACTIVATED",
      accessRestricted: a?.accessRestricted ?? false,
      lifetimeGrantedAt: a?.lifetimeGrantedAt ?? null,
      lifetimeGrantedBy: a?.lifetimeGrantedBy ?? null,
      lifetimeNotes: a?.lifetimeNotes ?? null,
    };
  }

  /** Super Admin turns Lifetime / All-Time Access on or off for one owner. */
  async setLifetimeAccess(id: string, enabled: boolean, adminId: string, notes?: string | null) {
    const owner = await this.findVisibleOwner(id);
    const access = await accessService.setLifetimeAccess(owner.id, enabled, adminId, notes);
    return { id: owner.id, name: owner.name, ...this.accessView(access) };
  }

  async createOwner(data: {
    name: string;
    email: string;
    phone: string;
    password: string;
    status?: OwnerStatus;
  }, adminId: string) {
    const existing = await prisma.user.findFirst({
      where: {
        OR: [{ email: data.email.toLowerCase().trim() }, { phone: data.phone.trim() }],
      },
    });

    if (existing) {
      throw httpError("An account with this email or phone number already exists.", 409);
    }

    await settingsService.assertPasswordPolicy(data.password);
    const hashedPassword = await hashPassword(data.password);

    const owner = await prisma.user.create({
      data: {
        name: data.name.trim(),
        email: data.email.toLowerCase().trim(),
        phone: data.phone.trim(),
        password: hashedPassword,
        role: Role.HALL_OWNER,
        status: data.status || OwnerStatus.APPROVED,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: "SUPERADMIN_CREATED_OWNER",
        details: { ownerId: owner.id, email: owner.email, status: owner.status },
      },
    });

    return {
      id: owner.id,
      name: owner.name,
      email: owner.email,
      phone: owner.phone,
      role: owner.role,
      status: owner.status,
      createdAt: owner.createdAt,
    };
  }

  async getAllOwners(params: {
    search?: string;
    status?: OwnerStatus;
    newOnly?: boolean;
    page?: number;
    limit?: number;
  }) {
    const page = Math.max(params.page || 1, 1);
    const limit = Math.min(Math.max(params.limit || 10, 1), 100);
    const skip = (page - 1) * limit;

    const staffIds = await getHiddenOwnerIds();
    const where: Prisma.UserWhereInput = {
      role: Role.HALL_OWNER,
      ...(staffIds.length > 0 ? { id: { notIn: staffIds } } : {}),
    };

    if (params.status) {
      where.status = params.status;
    }

    if (params.newOnly) {
      where.createdAt = { gte: new Date(Date.now() - NEW_SIGNUP_WINDOW_MS) };
    }

    if (params.search) {
      const q = params.search.trim();
      where.OR = [
        { name: { contains: q, mode: "insensitive" } },
        { email: { contains: q, mode: "insensitive" } },
        { phone: { contains: q, mode: "insensitive" } },
      ];
    }

    const [total, owners] = await Promise.all([
      prisma.user.count({ where }),
      prisma.user.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          status: true,
          createdAt: true,
          halls: { take: 1, orderBy: { createdAt: "asc" }, select: { name: true } },
          _count: {
            select: {
              halls: true,
            },
          },
        },
      }),
    ]);

    // Booking count + last login for each owner
    const lastLogins = await this.getLastLoginMap(owners.map((o) => o.id));
    const accessMap = await accessService.getAccessMap(owners.map((o) => o.id));
    const ownersWithStats = await Promise.all(
      owners.map(async (o) => {
        const totalBookings = await prisma.booking.count({
          where: { hall: { ownerId: o.id }, isDeleted: false },
        });
        const lastLoginAt = lastLogins.get(o.id) ?? null;
        return {
          ...o,
          hallsCount: o._count.halls,
          bookingsCount: totalBookings,
          lastLoginAt,
          isNew: Date.now() - o.createdAt.getTime() < NEW_SIGNUP_WINDOW_MS,
          isRecentlyActive: !!lastLoginAt && Date.now() - lastLoginAt.getTime() < ACTIVE_WINDOW_MS,
          hallName: o.halls?.[0]?.name ?? null,
          ...this.accessView(accessMap.get(o.id)),
        };
      })
    );

    return {
      owners: ownersWithStats,
      pagination: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getOwnerById(id: string) {
    const staffIds = await getHiddenOwnerIds();
    const owner = await prisma.user.findFirst({
      where: {
        id,
        role: Role.HALL_OWNER,
        ...(staffIds.length > 0 ? { NOT: { id: { in: staffIds } } } : {}),
      },
      include: {
        halls: {
          include: {
            _count: {
              select: { bookings: true },
            },
          },
        },
      },
    });

    if (!owner) {
      throw httpError("Hall Owner not found.", 404);
    }

    // Aggregate owner financials
    const bookings = await prisma.booking.findMany({
      where: { hall: { ownerId: id }, isDeleted: false },
      select: {
        totalAmount: true,
        advanceAmount: true,
        remainingAmount: true,
        commissionAmount: true,
        status: true,
      },
    });

    let totalRevenue = 0;
    let totalAdvance = 0;
    let totalRemaining = 0;
    let totalCommission = 0;

    for (const b of bookings) {
      if (b.status === "CONFIRMED") {
        totalRevenue += Number(b.totalAmount);
        totalAdvance += Number(b.advanceAmount);
        totalRemaining += Number(b.remainingAmount);
        totalCommission += Number(b.commissionAmount);
      }
    }

    return {
      id: owner.id,
      name: owner.name,
      email: owner.email,
      phone: owner.phone,
      status: owner.status,
      createdAt: owner.createdAt,
      halls: owner.halls,
      financials: {
        totalBookings: bookings.length,
        totalRevenue,
        totalAdvance,
        totalRemaining,
        totalCommission,
        ownerNet: totalRevenue - totalCommission,
      },
    };
  }

  async updateOwner(
    id: string,
    data: { name?: string; email?: string; phone?: string; status?: OwnerStatus },
    adminId: string
  ) {
    const staffIds = await getHiddenOwnerIds();
    const owner = await prisma.user.findFirst({
      where: {
        id,
        role: Role.HALL_OWNER,
        ...(staffIds.length > 0 ? { NOT: { id: { in: staffIds } } } : {}),
      },
    });
    if (!owner) {
      throw httpError("Hall Owner not found.", 404);
    }

    const updated = await prisma.user.update({
      where: { id },
      data: {
        name: data.name?.trim(),
        email: data.email?.toLowerCase().trim(),
        phone: data.phone?.trim(),
        status: data.status,
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        status: true,
        updatedAt: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: "SUPERADMIN_UPDATED_OWNER",
        details: { ownerId: id, changes: data },
      },
    });

    return updated;
  }

  async updateOwnerStatus(id: string, status: OwnerStatus, adminId: string) {
    const staffIds = await getHiddenOwnerIds();
    const owner = await prisma.user.findFirst({
      where: {
        id,
        role: Role.HALL_OWNER,
        ...(staffIds.length > 0 ? { NOT: { id: { in: staffIds } } } : {}),
      },
    });
    if (!owner) {
      throw httpError("Hall Owner not found.", 404);
    }

    const updated = await prisma.user.update({
      where: { id },
      data: { status },
      select: {
        id: true,
        name: true,
        email: true,
        status: true,
        updatedAt: true,
      },
    });

    // Blocking takes effect immediately: kill every session the owner has
    // (their staff accounts are denied automatically because the parent owner
    // is no longer APPROVED).
    if (status !== OwnerStatus.APPROVED) {
      await prisma.refreshToken.deleteMany({ where: { userId: id } });
    }

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: "SUPERADMIN_UPDATED_OWNER_STATUS",
        details: { ownerId: id, oldStatus: owner.status, newStatus: status },
      },
    });

    return updated;
  }

  async resetOwnerPassword(id: string, newPassword: string, adminId: string) {
    const staffIds = await getHiddenOwnerIds();
    const owner = await prisma.user.findFirst({
      where: {
        id,
        role: Role.HALL_OWNER,
        ...(staffIds.length > 0 ? { NOT: { id: { in: staffIds } } } : {}),
      },
    });
    if (!owner) {
      throw httpError("Hall Owner not found.", 404);
    }

    if (!newPassword || newPassword.length < 6) {
      throw httpError("Password must be at least 6 characters long.", 400);
    }

    await settingsService.assertPasswordPolicy(newPassword);
    const hashedPassword = await hashPassword(newPassword);

    await prisma.user.update({
      where: { id },
      data: { password: hashedPassword },
    });

    // Revoke any existing active refresh tokens to force re-login
    await prisma.refreshToken.deleteMany({
      where: { userId: id },
    });

    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: "SUPERADMIN_RESET_OWNER_PASSWORD",
        details: { ownerId: id, email: owner.email },
      },
    });

    return { success: true, message: "Password reset successfully." };
  }


  // ---------------------------------------------------------------
  // Recycle bin (soft delete)
  // ---------------------------------------------------------------

  /** Moves an owner to the recycle bin. They are blocked and signed out immediately. */
  async deleteOwner(id: string, adminId: string) {
    const owner = await this.findVisibleOwner(id);

    await prisma.$executeRaw`
      UPDATE "users"
      SET "deletedAt" = (NOW() AT TIME ZONE 'UTC'), "deletedPrevStatus" = ${owner.status}, "status" = ${OwnerStatus.BLOCKED}::"OwnerStatus", "updatedAt" = (NOW() AT TIME ZONE 'UTC')
      WHERE id = ${id}
    `;
    await prisma.refreshToken.deleteMany({ where: { userId: id } });
    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: "SUPERADMIN_DELETED_OWNER",
        details: { ownerId: id, email: owner.email },
      },
    });
    return { id, name: owner.name, email: owner.email };
  }

  async getRecycleBin() {
    await ensureStaffSchema();
    const rows = await prisma.$queryRaw<
      { id: string; name: string; email: string; phone: string | null; createdAt: Date; deletedAt: Date }[]
    >`
      SELECT id, name, email, phone, "createdAt", "deletedAt"
      FROM "users"
      WHERE "deletedAt" IS NOT NULL
        AND role = 'HALL_OWNER'::"Role"
        AND COALESCE("isStaff", false) = false
      ORDER BY "deletedAt" DESC
    `;

    const owners = await Promise.all(
      rows.map(async (o) => ({
        ...o,
        hallsCount: await prisma.hall.count({ where: { ownerId: o.id } }),
        bookingsCount: await prisma.booking.count({ where: { hall: { ownerId: o.id }, isDeleted: false } }),
      }))
    );
    return { owners };
  }

  private async findDeletedOwner(id: string) {
    await ensureStaffSchema();
    const rows = await prisma.$queryRaw<
      { id: string; name: string; email: string; deletedPrevStatus: string | null }[]
    >`
      SELECT id, name, email, "deletedPrevStatus"
      FROM "users"
      WHERE id = ${id}
        AND "deletedAt" IS NOT NULL
        AND role = 'HALL_OWNER'::"Role"
        AND COALESCE("isStaff", false) = false
      LIMIT 1
    `;
    if (!rows[0]) throw httpError("Owner not found in the recycle bin.", 404);
    return rows[0];
  }

  /** Brings an owner back with the status they had before deletion. */
  async restoreOwner(id: string, adminId: string) {
    const owner = await this.findDeletedOwner(id);
    const prev = owner.deletedPrevStatus === OwnerStatus.BLOCKED ? OwnerStatus.BLOCKED : OwnerStatus.APPROVED;

    await prisma.$executeRaw`
      UPDATE "users"
      SET "deletedAt" = NULL, "deletedPrevStatus" = NULL, "status" = ${prev}::"OwnerStatus", "updatedAt" = (NOW() AT TIME ZONE 'UTC')
      WHERE id = ${id}
    `;
    await prisma.auditLog.create({
      data: {
        userId: adminId,
        action: "SUPERADMIN_RESTORED_OWNER",
        details: { ownerId: id, email: owner.email, status: prev },
      },
    });
    return { id, name: owner.name, email: owner.email, status: prev };
  }

  /** Permanently erases an owner from the recycle bin together with all of their data. */
  async purgeOwner(id: string, adminId: string) {
    const owner = await this.findDeletedOwner(id);

    await prisma.$transaction(async (tx) => {
      // Bookings reference customers with RESTRICT, so remove them first.
      await tx.booking.deleteMany({ where: { hall: { ownerId: id } } });
      await tx.customer.deleteMany({ where: { ownerId: id } });
      await tx.hall.deleteMany({ where: { ownerId: id } });
      await tx.refreshToken.deleteMany({ where: { userId: id } });
      await tx.$executeRaw`DELETE FROM "users" WHERE "ownerId" = ${id}`; // their staff
      await tx.user.delete({ where: { id } });
      await tx.auditLog.create({
        data: {
          userId: adminId,
          action: "SUPERADMIN_PURGED_OWNER",
          details: { ownerId: id, email: owner.email, name: owner.name },
        },
      });
    });
    return { id };
  }

  private async findVisibleOwner(id: string) {
    const hidden = await getHiddenOwnerIds();
    const owner = await prisma.user.findFirst({
      where: {
        id,
        role: Role.HALL_OWNER,
        ...(hidden.length > 0 ? { NOT: { id: { in: hidden } } } : {}),
      },
    });
    if (!owner) throw httpError("Hall Owner not found.", 404);
    return owner;
  }
}

export const ownerService = new OwnerService();
