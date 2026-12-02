import { prisma } from "../config/prisma.js";
import { hashPassword, comparePassword } from "../utils/password.js";
import { signAccessToken, signRefreshToken, verifyRefreshToken } from "../utils/jwt.js";
import { Role, OwnerStatus } from "@prisma/client";
import { UserDTO, AuthPayload } from "../types/user.types.js";
import { ALL_STAFF_PERMISSIONS } from "../utils/permissions.js";
import {
  ensureStaffSchema,
  getUserStaffMeta,
  resolveEffectiveRoleAndPerms,
} from "../utils/staffSchema.js";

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
    email: string;
    phone: string;
    password: string;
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

    const hashedPassword = await hashPassword(data.password);

    const user = await prisma.user.create({
      data: {
        name: data.name.trim(),
        email: data.email.toLowerCase().trim(),
        phone: data.phone.trim(),
        password: hashedPassword,
        role: Role.HALL_OWNER,
        status: OwnerStatus.PENDING,
      },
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
      hallId: null,
      hallName: null,
      createdAt: user.createdAt,
      updatedAt: user.updatedAt,
    };

    return {
      user: userDto,
      message:
        "Registration successful. Your account is currently PENDING approval by the Super Admin. You will be able to access the dashboard once approved.",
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
    } else if (user.role === Role.HALL_OWNER) {
      if (user.status === OwnerStatus.PENDING) {
        throw new Error("Your account is currently PENDING Super Admin approval. Please contact support.");
      }
      if (user.status === OwnerStatus.BLOCKED) {
        throw new Error("Your account has been BLOCKED by the Super Admin. Access denied.");
      }
      if (user.status === OwnerStatus.REJECTED) {
        throw new Error("Your registration request was REJECTED by the Super Admin.");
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
