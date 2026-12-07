import crypto from "node:crypto";
import { OwnerStatus, Role } from "@prisma/client";
import { prisma } from "../config/prisma.js";
import { AuthPayload } from "../types/user.types.js";
import { settingsService } from "./settings.service.js";
import { hashPassword } from "../utils/password.js";
import { getEffectiveOwnerId, sanitizePermissions } from "../utils/permissions.js";
import { ensureStaffSchema, getUserStaffMeta } from "../utils/staffSchema.js";

export interface StaffMemberDTO {
  id: string;
  name: string;
  email: string;
  phone: string | null;
  isActive: boolean;
  permissions: string[];
  ownerId: string;
  createdAt: Date;
  updatedAt: Date;
}

export class StaffService {
  private async findScopedStaffOrThrow(staffId: string, actor: AuthPayload) {
    const ownerId = getEffectiveOwnerId(actor);
    const meta = await getUserStaffMeta(staffId);

    if (!meta || !meta.isStaff || meta.ownerId !== ownerId) {
      throw new Error("Staff member not found.");
    }

    if (actor.role === "STAFF" && meta.id === actor.userId) {
      throw new Error("Staff users cannot modify their own account or permissions.");
    }

    return { meta, ownerId };
  }

  async listStaff(actor: AuthPayload): Promise<StaffMemberDTO[]> {
    await ensureStaffSchema();
    const ownerId = getEffectiveOwnerId(actor);

    const rows = await prisma.$queryRaw<StaffMemberDTO[]>`
      SELECT
        id,
        name,
        email,
        phone,
        COALESCE("isActive", true) AS "isActive",
        COALESCE("permissions", ARRAY[]::TEXT[]) AS "permissions",
        "ownerId",
        "createdAt",
        "updatedAt"
      FROM "users"
      WHERE COALESCE("isStaff", false) = true
        AND "ownerId" = ${ownerId}
      ORDER BY "createdAt" DESC
    `;

    return rows.map((row) => ({
      ...row,
      permissions: sanitizePermissions(row.permissions),
    }));
  }

  async createStaff(
    actor: AuthPayload,
    data: {
      name: string;
      email: string;
      phone?: string;
      password: string;
      permissions?: string[];
      isActive?: boolean;
    }
  ): Promise<StaffMemberDTO> {
    await ensureStaffSchema();
    const ownerId = getEffectiveOwnerId(actor);
    const cleanEmail = data.email.toLowerCase().trim();
    const cleanPhone = data.phone?.trim() ? data.phone.trim() : null;
    const cleanPermissions = sanitizePermissions(data.permissions);
    const isActive = data.isActive ?? true;

    const existing = await prisma.user.findUnique({
      where: { email: cleanEmail },
      select: { id: true },
    });
    if (existing) {
      throw new Error("An account with this email address already exists.");
    }

    await settingsService.assertPasswordPolicy(data.password);
    const hashedPassword = await hashPassword(data.password);
    const newId = crypto.randomUUID();
    const now = new Date();

    await prisma.$executeRaw`
      INSERT INTO "users" (
        "id", "name", "email", "phone", "password", "role", "status",
        "isStaff", "ownerId", "permissions", "isActive", "createdAt", "updatedAt"
      ) VALUES (
        ${newId},
        ${data.name.trim()},
        ${cleanEmail},
        ${cleanPhone},
        ${hashedPassword},
        ${Role.HALL_OWNER}::"Role",
        ${OwnerStatus.APPROVED}::"OwnerStatus",
        true,
        ${ownerId},
        ${cleanPermissions}::TEXT[],
        ${isActive},
        ${now},
        ${now}
      )
    `;

    await prisma.auditLog.create({
      data: {
        userId: actor.userId,
        action: "STAFF_CREATED",
        details: {
          staffId: newId,
          email: cleanEmail,
          name: data.name.trim(),
          permissions: cleanPermissions,
          isActive,
        },
      },
    });

    const created = await getUserStaffMeta(newId);
    if (!created) {
      throw new Error("Failed to create staff member.");
    }

    return {
      id: created.id,
      name: created.name,
      email: created.email,
      phone: created.phone,
      isActive: created.isActive,
      permissions: sanitizePermissions(created.permissions),
      ownerId: ownerId,
      createdAt: created.createdAt,
      updatedAt: created.updatedAt,
    };
  }

  async updateStaff(
    actor: AuthPayload,
    staffId: string,
    data: {
      name?: string;
      email?: string;
      phone?: string | null;
      permissions?: string[];
      isActive?: boolean;
    }
  ): Promise<StaffMemberDTO> {
    const { meta, ownerId } = await this.findScopedStaffOrThrow(staffId, actor);

    const nextName = data.name ? data.name.trim() : meta.name;
    const nextEmail = data.email ? data.email.toLowerCase().trim() : meta.email;
    const nextPhone = data.phone !== undefined ? (data.phone?.trim() || null) : meta.phone;
    const nextPermissions =
      data.permissions !== undefined
        ? sanitizePermissions(data.permissions)
        : sanitizePermissions(meta.permissions);
    const nextIsActive = data.isActive !== undefined ? data.isActive : meta.isActive;

    if (nextEmail !== meta.email) {
      const existing = await prisma.user.findUnique({
        where: { email: nextEmail },
        select: { id: true },
      });
      if (existing && existing.id !== staffId) {
        throw new Error("Another account with this email address already exists.");
      }
    }

    const now = new Date();
    await prisma.$executeRaw`
      UPDATE "users"
      SET
        "name" = ${nextName},
        "email" = ${nextEmail},
        "phone" = ${nextPhone},
        "permissions" = ${nextPermissions}::TEXT[],
        "isActive" = ${nextIsActive},
        "updatedAt" = ${now}
      WHERE id = ${staffId} AND COALESCE("isStaff", false) = true AND "ownerId" = ${ownerId}
    `;

    if (!nextIsActive) {
      await prisma.refreshToken.deleteMany({ where: { userId: staffId } });
    }

    await prisma.auditLog.create({
      data: {
        userId: actor.userId,
        action: "STAFF_UPDATED",
        details: {
          staffId,
          email: nextEmail,
          permissions: nextPermissions,
          isActive: nextIsActive,
        },
      },
    });

    const updated = await getUserStaffMeta(staffId);
    return {
      id: updated!.id,
      name: updated!.name,
      email: updated!.email,
      phone: updated!.phone,
      isActive: updated!.isActive,
      permissions: sanitizePermissions(updated!.permissions),
      ownerId,
      createdAt: updated!.createdAt,
      updatedAt: updated!.updatedAt,
    };
  }

  async updateStatus(actor: AuthPayload, staffId: string, isActive: boolean): Promise<StaffMemberDTO> {
    return this.updateStaff(actor, staffId, { isActive });
  }

  async resetPassword(actor: AuthPayload, staffId: string, newPassword: string): Promise<void> {
    const { ownerId } = await this.findScopedStaffOrThrow(staffId, actor);
    await settingsService.assertPasswordPolicy(newPassword);
    const hashed = await hashPassword(newPassword);
    const now = new Date();

    await prisma.$executeRaw`
      UPDATE "users"
      SET "password" = ${hashed}, "updatedAt" = ${now}
      WHERE id = ${staffId} AND COALESCE("isStaff", false) = true AND "ownerId" = ${ownerId}
    `;

    await prisma.refreshToken.deleteMany({ where: { userId: staffId } });

    await prisma.auditLog.create({
      data: {
        userId: actor.userId,
        action: "STAFF_PASSWORD_RESET",
        details: { staffId },
      },
    });
  }

  async deleteStaff(actor: AuthPayload, staffId: string): Promise<void> {
    const { meta } = await this.findScopedStaffOrThrow(staffId, actor);

    await prisma.refreshToken.deleteMany({ where: { userId: staffId } });
    await prisma.user.delete({ where: { id: staffId } });

    await prisma.auditLog.create({
      data: {
        userId: actor.userId,
        action: "STAFF_DELETED",
        details: { staffId, email: meta.email, name: meta.name },
      },
    });
  }
}

export const staffService = new StaffService();
