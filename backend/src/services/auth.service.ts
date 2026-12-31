import { prisma } from "../config/prisma.js";
import { hashPassword, comparePassword } from "../utils/password.js";
import { signAccessToken, signRefreshToken, verifyRefreshToken } from "../utils/jwt.js";
import { Role, OwnerStatus, HallStatus } from "@prisma/client";
import { UserDTO, AuthPayload } from "../types/user.types.js";
import { settingsService } from "./settings.service.js";
import { sendSignupEmails, sendTrialStartedEmail } from "./trialEmail.service.js";
import { accessService, TRIAL_DAYS } from "./access.service.js";
import { ALL_STAFF_PERMISSIONS } from "../utils/permissions.js";
import {
  ensureStaffSchema,
  getUserStaffMeta,
  resolveEffectiveRoleAndPerms,
} from "../utils/staffSchema.js";

export { TRIAL_DAYS };

/** Trial / lifetime fields for the user object (staff see their hall owner's access). */
async function accessFields(role: string, userId: string, ownerId: string | null) {
  const key = role === "STAFF" ? ownerId : role === "HALL_OWNER" ? userId : null;
  if (!key) return {};
  const a = await accessService.getAccessInfo(key);
  return {
    trialStartedAt: a.trialStartedAt,
    trialEndsAt: a.trialEndsAt,
    trialStatus: a.trialStatus,
    trialDaysLeft: a.trialDaysLeft,
    isLifetimeAccess: a.isLifetimeAccess,
    accessRestricted: a.accessRestricted,
  };
}

export class AuthService {
  private async getHallContext(userId: string, isStaff: boolean, ownerId?: string | null) {
    const targetOwnerId = isStaff && ownerId ? ownerId : userId;
    const hall = await prisma.hall.findFirst({
      where: { ownerId: targetOwnerId },
      orderBy: { createdAt: "asc" },
      select: { id: true, name: true },
    });
    return {
      hallId: hall?.id || null,
      hallName: hall?.name || null,
    };
  }

  async register(data: {
    name: string;
    hallName: string;
    email: string;
    phone: string;
    password: string;
    trial?: boolean;
  }): Promise<{ user: UserDTO; message: string }> {
    await ensureStaffSchema();
    const existing = await prisma.user.findFirst({
      where: {
        OR: [{ email: data.email.toLowerCase().trim() }, { phone: data.phone.trim() }],
      },
    });

    if (existing) {
      if (existing.email.toLowerCase() === data.email.toLowerCase()) {
        throw new Error("An account with this email address already exists.");
      }
      throw new Error("An account with this phone number already exists.");
    }

    await settingsService.assertPasswordPolicy(data.password);
    const hashedPassword = await hashPassword(data.password);

    const { user, hall } = await prisma.$transaction(async (tx) => {
      const owner = await tx.user.create({
        data: {
          name: data.name.trim(),
          email: data.email.toLowerCase().trim(),
          phone: data.phone.trim(),
          password: hashedPassword,
          role: Role.HALL_OWNER,
          // Owners are active immediately; the Super Admin can block them later.
          status: OwnerStatus.APPROVED,
        },
      });

      const createdHall = await tx.hall.create({
        data: {
          ownerId: owner.id,
          name: data.hallName.trim(),
          city: "Peshawar",
          area: "Not specified",
          address: "Not specified",
          capacity: 500,
          priceWeekday: 150000,
          priceWeekend: 180000,
          status: HallStatus.APPROVED,
        },
      });

      return { user: owner, hall: createdHall };
    });

    // "New owner signed up" alert to the Super Admin (background). The 7-day trial and the
    // owner's welcome email start the first time they sign in.
    sendSignupEmails({
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      createdAt: user.createdAt,
      trialEndsAt: null,
    });

    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: "OWNER_REGISTERED",
        details: { email: user.email, name: user.name, status: user.status },
      },
    });

    const userDto: UserDTO = {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: "HALL_OWNER",
      status: user.status,
      isStaff: false,
      ownerId: null,
      permissions: ALL_STAFF_PERMISSIONS,
      isActive: true,
      hallId: hall.id,
      hallName: hall.name,
      trialEndsAt: null,
      trialStatus: "NOT_STARTED",
      trialDaysLeft: null,
      isLifetimeAccess: false,
      accessRestricted: false,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };

    return {
      user: userDto,
      message: "Account created successfully. You can sign in now.",
    };
  }

  async login(
    email: string,
    rawPassword: string,
    ipAddress?: string
  ): Promise<{
    user: UserDTO;
    accessToken: string;
    refreshToken: string;
  }> {
    await ensureStaffSchema();
    const user = await prisma.user.findUnique({
      where: { email: email.toLowerCase().trim() },
    });

    if (!user) {
      throw new Error("Invalid email or password.");
    }

    const isMatch = await comparePassword(rawPassword, user.password);
    if (!isMatch) {
      throw new Error("Invalid email or password.");
    }

    const meta = await getUserStaffMeta(user.id);
    if (!meta) {
      throw new Error("Invalid email or password.");
    }

    const resolved = resolveEffectiveRoleAndPerms(meta);

    if (resolved.effectiveRole === "STAFF") {
      if (!meta.isActive) {
        throw new Error("Your staff account has been deactivated by the hall owner. Contact your owner.");
      }
      if (!resolved.ownerId) {
        throw new Error("Staff account is missing an assigned hall owner.");
      }
      const parentOwner = await prisma.user.findUnique({
        where: { id: resolved.ownerId },
        select: { status: true },
      });
      if (!parentOwner || parentOwner.status !== OwnerStatus.APPROVED) {
        throw new Error("Your hall owner's account is currently inactive or pending approval.");
      }
    } else if (user.role === Role.HALL_OWNER && user.status !== OwnerStatus.APPROVED) {
      throw new Error("Your account has been BLOCKED by the Super Admin. Access denied.");
    }

    if (resolved.effectiveRole !== "SUPER_ADMIN") {
      const policy = await settingsService.getSecurityPolicy();
      if (policy.maintenanceMode) {
        throw Object.assign(
          new Error("The platform is under maintenance. Please try again shortly."),
          { statusCode: 503 }
        );
      }
    }

    // First sign-in of a hall owner starts the one-time 7-day free trial (never restarts)
    if (resolved.effectiveRole === "HALL_OWNER") {
      const started = await accessService.startTrialOnFirstLogin(user.id);
      if (started) {
        sendTrialStartedEmail({ id: user.id, name: user.name, email: user.email, trialEndsAt: started.trialEndsAt });
      }
    }

    const authPayload: AuthPayload = {
      userId: user.id,
      email: user.email,
      role: resolved.effectiveRole,
      name: user.name,
      status: user.status,
      isStaff: meta.isStaff,
      ownerId: resolved.ownerId,
      permissions: resolved.effectivePermissions,
    };

    const accessToken = signAccessToken(authPayload);
    const refreshToken = signRefreshToken({ userId: user.id });

    // Store refresh token in DB with 7-day expiration
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        token: refreshToken,
        expiresAt,
      },
    });

    await prisma.auditLog.create({
      data: {
        userId: user.id,
        action: "USER_LOGIN",
        ipAddress: ipAddress || null,
        details: { role: resolved.effectiveRole, email: user.email, isStaff: meta.isStaff },
      },
    });

    const hallCtx = await this.getHallContext(user.id, meta.isStaff, resolved.ownerId);

    const userDto: UserDTO = {
      id: user.id,
      name: user.name,
      email: user.email,
      phone: user.phone,
      role: resolved.effectiveRole,
      status: user.status,
      isStaff: meta.isStaff,
      ownerId: resolved.ownerId,
      permissions: resolved.effectivePermissions,
      isActive: meta.isActive,
      hallId: hallCtx.hallId,
      hallName: hallCtx.hallName,
      ...(await accessFields(resolved.effectiveRole, user.id, resolved.ownerId)),
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };

    return { user: userDto, accessToken, refreshToken };
  }

  async refreshToken(oldRefreshToken: string): Promise<{ accessToken: string; refreshToken: string }> {
    await ensureStaffSchema();
    let decoded: { userId: string };
    try {
      decoded = verifyRefreshToken(oldRefreshToken);
    } catch {
      throw new Error("Invalid or expired refresh token. Please log in again.");
    }

    const savedToken = await prisma.refreshToken.findUnique({
      where: { token: oldRefreshToken },
      include: { user: true },
    });

    if (!savedToken || savedToken.expiresAt < new Date()) {
      if (savedToken) {
        await prisma.refreshToken.delete({ where: { id: savedToken.id } });
      }
      throw new Error("Refresh token expired or invalid.");
    }

    const user = savedToken.user;
    const meta = await getUserStaffMeta(user.id);
    if (!meta) {
      throw new Error("Account no longer exists.");
    }
    const resolved = resolveEffectiveRoleAndPerms(meta);

    if (resolved.effectiveRole === "STAFF") {
      if (!meta.isActive) {
        throw new Error("Staff account is inactive.");
      }
      const parentOwner = resolved.ownerId
        ? await prisma.user.findUnique({ where: { id: resolved.ownerId }, select: { status: true } })
        : null;
      if (!parentOwner || parentOwner.status !== OwnerStatus.APPROVED) {
        throw new Error("Hall owner account is no longer active or approved.");
      }
    } else if (user.role === Role.HALL_OWNER && user.status !== OwnerStatus.APPROVED) {
      throw new Error("Account is no longer active or approved.");
    }

    // Refresh Token Rotation: Delete old, issue new
    await prisma.refreshToken.delete({ where: { id: savedToken.id } });

    const authPayload: AuthPayload = {
      userId: user.id,
      email: user.email,
      role: resolved.effectiveRole,
      name: user.name,
      status: user.status,
      isStaff: meta.isStaff,
      ownerId: resolved.ownerId,
      permissions: resolved.effectivePermissions,
    };

    const newAccessToken = signAccessToken(authPayload);
    const newRefreshToken = signRefreshToken({ userId: user.id });

    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    await prisma.refreshToken.create({
      data: {
        userId: user.id,
        token: newRefreshToken,
        expiresAt,
      },
    });

    return { accessToken: newAccessToken, refreshToken: newRefreshToken };
  }

  async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw Object.assign(new Error("User not found."), { statusCode: 404 });

    const ok = await comparePassword(currentPassword, user.password);
    if (!ok) throw Object.assign(new Error("Current password is incorrect."), { statusCode: 400 });
    if (currentPassword === newPassword) {
      throw Object.assign(new Error("New password must be different from the current one."), {
        statusCode: 400,
      });
    }
    await settingsService.assertPasswordPolicy(newPassword);

    await prisma.user.update({ where: { id: userId }, data: { password: await hashPassword(newPassword) } });
    // Sign out every other session; the caller keeps their current access token until it expires.
    await prisma.refreshToken.deleteMany({ where: { userId } });
    await prisma.auditLog.create({ data: { userId, action: "PASSWORD_CHANGED" } });
  }

  /** Sign out: the refresh token itself proves which session to end. */
  async revokeSession(refreshToken: string): Promise<void> {
    const saved = await prisma.refreshToken.findUnique({ where: { token: refreshToken } });
    if (saved) await this.logout(saved.userId, refreshToken);
  }

  async logout(userId: string, refreshToken?: string): Promise<void> {
    if (refreshToken) {
      await prisma.refreshToken.deleteMany({
        where: { token: refreshToken },
      });
    } else {
      await prisma.refreshToken.deleteMany({
        where: { userId },
      });
    }

    await prisma.auditLog.create({
      data: {
        userId,
        action: "USER_LOGOUT",
      },
    });
  }

  async getMe(userId: string): Promise<UserDTO> {
    const meta = await getUserStaffMeta(userId);
    if (!meta) {
      throw new Error("User not found.");
    }
    const resolved = resolveEffectiveRoleAndPerms(meta);
    const hallCtx = await this.getHallContext(meta.id, meta.isStaff, resolved.ownerId);

    return {
      id: meta.id,
      name: meta.name,
      email: meta.email,
      phone: meta.phone,
      role: resolved.effectiveRole,
      status: meta.status,
      isStaff: meta.isStaff,
      ownerId: resolved.ownerId,
      permissions: resolved.effectivePermissions,
      isActive: meta.isActive,
      hallId: hallCtx.hallId,
      hallName: hallCtx.hallName,
      ...(await accessFields(resolved.effectiveRole, meta.id, resolved.ownerId)),
      createdAt: meta.createdAt,
      updatedAt: meta.updatedAt,
    };
  }

  async updateProfile(userId: string, data: { name?: string; phone?: string }): Promise<UserDTO> {
    await prisma.user.update({
      where: { id: userId },
      data: {
        ...(data.name ? { name: data.name.trim() } : {}),
        ...(data.phone !== undefined ? { phone: data.phone.trim() } : {}),
      },
    });

    return this.getMe(userId);
  }
}

export const authService = new AuthService();
