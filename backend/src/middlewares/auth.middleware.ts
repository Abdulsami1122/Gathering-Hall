import { Request, Response, NextFunction } from "express";
import { OwnerStatus } from "@prisma/client";
import { verifyAccessToken } from "../utils/jwt.js";
import { apiError } from "../utils/apiResponse.js";
import { prisma } from "../config/prisma.js";
import { AppRole } from "../types/user.types.js";
import { StaffPermission, hasPermission } from "../utils/permissions.js";
import { settingsService } from "../services/settings.service.js";
import { getUserStaffMeta, resolveEffectiveRoleAndPerms } from "../utils/staffSchema.js";

export async function authenticate(req: Request, res: Response, next: NextFunction): Promise<void> {
  const cookieToken: string | null = req.cookies?.auth_token || null;
  const bearerToken: string | null = req.headers.authorization?.startsWith("Bearer ")
    ? req.headers.authorization.substring(7)
    : null;

  if (!cookieToken && !bearerToken) {
    apiError(res, "Authentication required. Please log in.", 401);
    return;
  }

  try {
    let payload;
    if (cookieToken) {
      try {
        payload = verifyAccessToken(cookieToken);
      } catch (cookieErr) {
        if (bearerToken && bearerToken !== cookieToken) {
          payload = verifyAccessToken(bearerToken);
        } else {
          throw cookieErr;
        }
      }
    } else if (bearerToken) {
      payload = verifyAccessToken(bearerToken);
    }

    if (!payload) {
      apiError(res, "Invalid or expired session. Please log in again.", 401);
      return;
    }

    const meta = await getUserStaffMeta(payload.userId);
    if (!meta) {
      apiError(res, "Account no longer exists. Please log in again.", 401);
      return;
    }

    const resolved = resolveEffectiveRoleAndPerms(meta);

    if (resolved.effectiveRole === "STAFF") {
      if (!meta.isActive) {
        apiError(res, "Your staff account has been deactivated by the hall owner.", 403);
        return;
      }
      if (!resolved.ownerId) {
        apiError(res, "Staff account is missing an assigned hall owner.", 403);
        return;
      }
      const parentOwner = await prisma.user.findUnique({
        where: { id: resolved.ownerId },
        select: { status: true },
      });
      if (!parentOwner || parentOwner.status !== OwnerStatus.APPROVED) {
        apiError(res, "Hall owner account is not active or approved.", 403);
        return;
      }
    }

    if (resolved.effectiveRole !== "SUPER_ADMIN") {
      const policy = await settingsService.getSecurityPolicy();
      if (policy.maintenanceMode) {
        apiError(res, "The platform is under maintenance. Please try again shortly.", 503);
        return;
      }
    }

    req.user = {
      userId: meta.id,
      email: meta.email,
      role: resolved.effectiveRole,
      name: meta.name,
      status: meta.status,
      isStaff: meta.isStaff,
      ownerId: resolved.ownerId,
      permissions: resolved.effectivePermissions,
    };

    next();
  } catch {
    apiError(res, "Invalid or expired session. Please log in again.", 401);
  }
}

export function requireRole(allowedRoles: AppRole[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      apiError(res, "Authentication required", 401);
      return;
    }

    if (!allowedRoles.includes(req.user.role)) {
      apiError(res, "You do not have permission to access this resource", 403);
      return;
    }

    // If Hall Owner, check if approved
    if (req.user.role === "HALL_OWNER" && req.user.status !== OwnerStatus.APPROVED) {
      apiError(
        res,
        `Your account status is ${req.user.status}. Only approved Hall Owners can manage halls and bookings.`,
        403
      );
      return;
    }

    next();
  };
}

export function requirePermission(required: StaffPermission | StaffPermission[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      apiError(res, "Authentication required", 401);
      return;
    }

    if (!hasPermission(req.user, required)) {
      apiError(res, "Access denied. You do not have permission for this action.", 403);
      return;
    }

    next();
  };
}
