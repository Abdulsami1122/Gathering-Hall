import { Router } from "express";
import { paymentController } from "../controllers/payment.controller.js";
import { authenticate, requirePermission, requireRole } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  createPaymentSchema,
  waiveRemainingSchema,
  createRefundSchema,
  completeRefundSchema,
} from "../validators/payment.validator.js";
import { STAFF_PERMISSIONS } from "../utils/permissions.js";

const router = Router();

router.use(authenticate, requireRole(["SUPER_ADMIN", "HALL_OWNER", "STAFF"]));

router.post(
  "/",
  requirePermission(STAFF_PERMISSIONS.MANAGE_PAYMENTS),
  validate(createPaymentSchema),
  (req, res, next) => paymentController.addPayment(req, res, next)
);

router.post(
  "/waive",
  requirePermission(STAFF_PERMISSIONS.MANAGE_PAYMENTS),
  validate(waiveRemainingSchema),
  (req, res, next) => paymentController.waiveRemaining(req, res, next)
);

router.get(
  "/refunds",
  requirePermission([STAFF_PERMISSIONS.MANAGE_PAYMENTS, STAFF_PERMISSIONS.VIEW_PAYMENT_HISTORY]),
  (req, res, next) => paymentController.getRefunds(req, res, next)
);

router.post(
  "/refunds",
  requirePermission(STAFF_PERMISSIONS.MANAGE_PAYMENTS),
  validate(createRefundSchema),
  (req, res, next) => paymentController.createRefund(req, res, next)
);

router.patch(
  "/refunds/:refundId/complete",
  requirePermission(STAFF_PERMISSIONS.MANAGE_PAYMENTS),
  validate(completeRefundSchema),
  (req, res, next) => paymentController.completeRefund(req, res, next)
);

router.get(
  "/",
  requirePermission([STAFF_PERMISSIONS.MANAGE_PAYMENTS, STAFF_PERMISSIONS.VIEW_PAYMENT_HISTORY]),
  (req, res, next) => paymentController.getAll(req, res, next)
);

router.post(
  "/:id/refund",
  requirePermission(STAFF_PERMISSIONS.MANAGE_PAYMENTS),
  (req, res, next) => paymentController.refund(req, res, next)
);

export default router;
