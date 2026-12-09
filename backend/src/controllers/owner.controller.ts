import { Request, Response, NextFunction } from "express";
import { ownerService } from "../services/owner.service.js";
import { apiSuccess, apiError } from "../utils/apiResponse.js";
import { OwnerStatus } from "@prisma/client";

export class OwnerController {
  async create(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        apiError(res, "Authentication required", 401);
        return;
      }
      const owner = await ownerService.createOwner(req.body, req.user.userId);
      apiSuccess(res, { owner }, "Hall Owner created successfully", 201);
    } catch (err: unknown) {
      next(err);
    }
  }

  async getAll(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const search = req.query.search as string | undefined;
      const status = req.query.status as OwnerStatus | undefined;
      const newOnly = req.query.newOnly === "true";
      const page = req.query.page ? parseInt(req.query.page as string, 10) : 1;
      const limit = req.query.limit ? parseInt(req.query.limit as string, 10) : 10;

      const result = await ownerService.getAllOwners({ search, status, newOnly, page, limit });
      apiSuccess(res, result);
    } catch (err: unknown) {
      next(err);
    }
  }

  async getAccessSummary(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const summary = await ownerService.getAccessSummary();
      apiSuccess(res, { summary });
    } catch (err: unknown) {
      next(err);
    }
  }

  async getById(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const id = req.params.id as string;
      const owner = await ownerService.getOwnerById(id);
      apiSuccess(res, { owner });
    } catch (err: unknown) {
      next(err);
    }
  }

  async update(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        apiError(res, "Authentication required", 401);
        return;
      }
      const id = req.params.id as string;
      const owner = await ownerService.updateOwner(id, req.body, req.user.userId);
      apiSuccess(res, { owner }, "Owner updated successfully");
    } catch (err: unknown) {
      next(err);
    }
  }

  async updateStatus(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        apiError(res, "Authentication required", 401);
        return;
      }
      const id = req.params.id as string;
      const { status } = req.body;
      const owner = await ownerService.updateOwnerStatus(id, status, req.user.userId);
      apiSuccess(res, { owner }, `Owner status updated to ${status}`);
    } catch (err: unknown) {
      next(err);
    }
  }

  async resetPassword(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        apiError(res, "Authentication required", 401);
        return;
      }
      const id = req.params.id as string;
      const { newPassword } = req.body;
      const result = await ownerService.resetOwnerPassword(id, newPassword, req.user.userId);
      apiSuccess(res, result, "Owner password reset successfully");
    } catch (err: unknown) {
      next(err);
    }
  }

  async setLifetimeAccess(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const { enabled, notes } = req.body;
      const result = await ownerService.setLifetimeAccess(req.params.id as string, enabled, req.user!.userId, notes);
      apiSuccess(
        res,
        { owner: result },
        enabled ? "Lifetime access enabled. Full access restored." : "Lifetime access disabled."
      );
    } catch (err: unknown) {
      next(err);
    }
  }

  async remove(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await ownerService.deleteOwner(req.params.id as string, req.user!.userId);
      apiSuccess(res, { owner: result }, "Owner moved to the recycle bin");
    } catch (err: unknown) {
      next(err);
    }
  }

  async getRecycleBin(_req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      apiSuccess(res, await ownerService.getRecycleBin());
    } catch (err: unknown) {
      next(err);
    }
  }

  async restore(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const result = await ownerService.restoreOwner(req.params.id as string, req.user!.userId);
      apiSuccess(res, { owner: result }, "Owner restored");
    } catch (err: unknown) {
      next(err);
    }
  }

  async purge(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      await ownerService.purgeOwner(req.params.id as string, req.user!.userId);
      apiSuccess(res, null, "Owner permanently deleted");
    } catch (err: unknown) {
      next(err);
    }
  }
}

export const ownerController = new OwnerController();
