import { Router } from "express";
import { customerController } from "../controllers/customer.controller.js";
import { authenticate, requirePermission, requireRole } from "../middlewares/auth.middleware.js";
import { STAFF_PERMISSIONS } from "../utils/permissions.js";

const router = Router();

router.use(authenticate, requireRole(["SUPER_ADMIN", "HALL_OWNER", "STAFF"]));

const readCustomerPerms = [
  STAFF_PERMISSIONS.MANAGE_BOOKINGS,
  STAFF_PERMISSIONS.MANAGE_PAYMENTS,
  STAFF_PERMISSIONS.VIEW_PAYMENT_HISTORY,
];

router.get("/", requirePermission(readCustomerPerms), (req, res, next) =>
  customerController.getAll(req, res, next)
);
router.get("/search", requirePermission(readCustomerPerms), (req, res, next) =>
  customerController.getAll(req, res, next)
);
router.delete(
  "/cleanup/inactive",
  requirePermission(STAFF_PERMISSIONS.MANAGE_BOOKINGS),
  (req, res, next) => customerController.cleanupInactive(req, res, next)
);
router.delete("/:id", requirePermission(STAFF_PERMISSIONS.MANAGE_BOOKINGS), (req, res, next) =>
  customerController.delete(req, res, next)
);
router.get("/:id", requirePermission(readCustomerPerms), (req, res, next) =>
  customerController.getById(req, res, next)
);
router.get("/:id/bookings", requirePermission(readCustomerPerms), (req, res, next) =>
  customerController.getBookings(req, res, next)
);
router.get("/:id/ledger", requirePermission(readCustomerPerms), (req, res, next) =>
  customerController.getLedger(req, res, next)
);

export default router;
