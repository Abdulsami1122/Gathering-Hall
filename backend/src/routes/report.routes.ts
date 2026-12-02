import { Router } from "express";
import { reportController } from "../controllers/report.controller.js";
import { authenticate, requirePermission, requireRole } from "../middlewares/auth.middleware.js";
import { STAFF_PERMISSIONS } from "../utils/permissions.js";

const router = Router();

router.use(authenticate, requireRole(["SUPER_ADMIN", "HALL_OWNER", "STAFF"]));

router.get(
  "/overview",
  requirePermission(STAFF_PERMISSIONS.DASHBOARD_ACCESS),
  (req, res, next) => reportController.getOverview(req, res, next)
);

router.get(
  "/halls",
  requirePermission(STAFF_PERMISSIONS.VIEW_REPORTS),
  (req, res, next) => reportController.getHallIncome(req, res, next)
);

// Commission reports are Super Admin only
router.get(
  "/commission",
  requireRole(["SUPER_ADMIN"]),
  (req, res, next) => reportController.getCommissionReports(req, res, next)
);

export default router;
