import { Request, Response, NextFunction } from "express";
import { reportService } from "../services/report.service.js";
import { apiSuccess, apiError } from "../utils/apiResponse.js";
import { getEffectiveOwnerId, isOwnerOrStaff } from "../utils/permissions.js";

export class ReportController {
  async getOverview(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        apiError(res, "Authentication required", 401);
        return;
      }
      const startDate = req.query.startDate as string | undefined;
      const endDate = req.query.endDate as string | undefined;
      const data = await reportService.getOverview(req.user, { startDate, endDate });
      apiSuccess(res, data);
    } catch (err: unknown) {
      next(err);
    }
  }

  async getCommissionReports(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      const data = await reportService.getCommissionReports();
      apiSuccess(res, { report: data, ...data });
    } catch (err: unknown) {
      next(err);
    }
  }

  async getHallIncome(req: Request, res: Response, next: NextFunction): Promise<void> {
    try {
      if (!req.user) {
        apiError(res, "Authentication required", 401);
        return;
      }
      const startDate = req.query.startDate as string | undefined;
      const endDate = req.query.endDate as string | undefined;
      const ownerScopeId = isOwnerOrStaff(req.user) ? getEffectiveOwnerId(req.user) : undefined;
      const [data, summaries, monthlyChart] = await Promise.all([
        reportService.getHallIncomeReport(req.user, { startDate, endDate }),
        reportService.getPaymentDateSummaries(req.user),
        reportService.getMonthlyRevenueChart(ownerScopeId, { startDate, endDate }),
      ]);
      apiSuccess(res, {
        halls: data,
        reports: data,
        monthlySummary: summaries.monthlySummary,
        yearlySummary: summaries.yearlySummary,
        monthlyChart,
      });
    } catch (err: unknown) {
      next(err);
    }
  }
}

export const reportController = new ReportController();
