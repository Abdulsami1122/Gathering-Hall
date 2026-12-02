import { Request, Response, NextFunction } from "express";
import { staffService } from "../services/staff.service.js";
import { apiError, apiSuccess } from "../utils/apiResponse.js";

export class StaffController {
  async list(req: Request, res: Response, next: NextFunction) {
    try {
      const staff = await staffService.listStaff(req.user!);
      apiSuccess(res, { staff });
    } catch (err: unknown) {
      next(err);
    }
  }

  async create(req: Request, res: Response, next: NextFunction) {
    try {
      const staff = await staffService.createStaff(req.user!, req.body);
      apiSuccess(res, { staff }, "Staff account created successfully", 201);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to create staff member";
      if (msg.includes("already exists")) {
        apiError(res, msg, 409);
        return;
      }
      next(err);
    }
  }

  async update(req: Request, res: Response, next: NextFunction) {
    try {
      const staff = await staffService.updateStaff(req.user!, String(req.params.id), req.body);
      apiSuccess(res, { staff }, "Staff account updated successfully");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to update staff member";
      if (msg.includes("not found")) {
        apiError(res, msg, 404);
        return;
      }
      if (msg.includes("cannot modify their own")) {
        apiError(res, msg, 403);
        return;
      }
      if (msg.includes("already exists")) {
        apiError(res, msg, 409);
        return;
      }
      next(err);
    }
  }

  async updateStatus(req: Request, res: Response, next: NextFunction) {
    try {
      const staff = await staffService.updateStatus(
        req.user!,
        String(req.params.id),
        Boolean(req.body.isActive)
      );
      apiSuccess(
        res,
        { staff },
        `Staff account ${req.body.isActive ? "activated" : "deactivated"} successfully`
      );
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to update status";
      if (msg.includes("not found")) {
        apiError(res, msg, 404);
        return;
      }
      if (msg.includes("cannot modify their own")) {
        apiError(res, msg, 403);
        return;
      }
      next(err);
    }
  }

  async resetPassword(req: Request, res: Response, next: NextFunction) {
    try {
      await staffService.resetPassword(req.user!, String(req.params.id), req.body.newPassword);
      apiSuccess(res, null, "Staff password updated successfully");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to reset password";
      if (msg.includes("not found")) {
        apiError(res, msg, 404);
        return;
      }
      if (msg.includes("cannot modify their own")) {
        apiError(res, msg, 403);
        return;
      }
      next(err);
    }
  }

  async remove(req: Request, res: Response, next: NextFunction) {
    try {
      await staffService.deleteStaff(req.user!, String(req.params.id));
      apiSuccess(res, null, "Staff account deleted successfully");
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : "Failed to delete staff member";
      if (msg.includes("not found")) {
        apiError(res, msg, 404);
        return;
      }
      if (msg.includes("cannot modify their own")) {
        apiError(res, msg, 403);
        return;
      }
      next(err);
    }
  }
}

export const staffController = new StaffController();
