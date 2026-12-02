import { Router } from "express";
import { bookingController } from "../controllers/booking.controller.js";
import { authenticate, requirePermission, requireRole } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  createBookingSchema,
  updateBookingSchema,
  confirmBookingSchema,
  cancelBookingSchema,
  extendHoldSchema,
  blockDateSchema,
} from "../validators/booking.validator.js";
import { STAFF_PERMISSIONS } from "../utils/permissions.js";

const router = Router();

// Availability check for calendar & booking dates
router.get(
  "/availability",
  authenticate,
  requireRole(["SUPER_ADMIN", "HALL_OWNER", "STAFF"]),
  requirePermission([STAFF_PERMISSIONS.MANAGE_CALENDAR, STAFF_PERMISSIONS.MANAGE_BOOKINGS]),
  (req, res, next) => bookingController.getAvailability(req, res, next)
);

router.use(authenticate, requireRole(["SUPER_ADMIN", "HALL_OWNER", "STAFF"]));

router.post(
  "/",
  requirePermission(STAFF_PERMISSIONS.MANAGE_BOOKINGS),
  validate(createBookingSchema),
  (req, res, next) => bookingController.create(req, res, next)
);

router.get(
  "/",
  requirePermission([
    STAFF_PERMISSIONS.MANAGE_BOOKINGS,
    STAFF_PERMISSIONS.MANAGE_CALENDAR,
    STAFF_PERMISSIONS.MANAGE_PAYMENTS,
    STAFF_PERMISSIONS.VIEW_PAYMENT_HISTORY,
  ]),
  (req, res, next) => bookingController.getAll(req, res, next)
);

// Recycle Bin routes (must precede /:id)
router.get(
  "/recycle-bin",
  requirePermission(STAFF_PERMISSIONS.MANAGE_BOOKINGS),
  (req, res, next) => bookingController.getRecycleBin(req, res, next)
);

router.delete(
  "/recycle-bin/empty",
  requirePermission(STAFF_PERMISSIONS.MANAGE_BOOKINGS),
  (req, res, next) => bookingController.emptyRecycleBin(req, res, next)
);

router.post(
  "/:id/restore",
  requirePermission(STAFF_PERMISSIONS.MANAGE_BOOKINGS),
  (req, res, next) => bookingController.restoreFromRecycleBin(req, res, next)
);

router.delete(
  "/:id/permanent",
  requirePermission(STAFF_PERMISSIONS.MANAGE_BOOKINGS),
  (req, res, next) => bookingController.permanentlyDelete(req, res, next)
);

router.delete(
  "/:id",
  requirePermission(STAFF_PERMISSIONS.MANAGE_BOOKINGS),
  (req, res, next) => bookingController.moveToRecycleBin(req, res, next)
);

router.get(
  "/:id",
  requirePermission([
    STAFF_PERMISSIONS.MANAGE_BOOKINGS,
    STAFF_PERMISSIONS.MANAGE_CALENDAR,
    STAFF_PERMISSIONS.MANAGE_PAYMENTS,
    STAFF_PERMISSIONS.VIEW_PAYMENT_HISTORY,
  ]),
  (req, res, next) => bookingController.getById(req, res, next)
);

router.put(
  "/:id",
  requirePermission(STAFF_PERMISSIONS.MANAGE_BOOKINGS),
  validate(updateBookingSchema),
  (req, res, next) => bookingController.update(req, res, next)
);

router.patch(
  "/:id",
  requirePermission(STAFF_PERMISSIONS.MANAGE_BOOKINGS),
  validate(updateBookingSchema),
  (req, res, next) => bookingController.update(req, res, next)
);

router.patch(
  "/:id/confirm",
  requirePermission(STAFF_PERMISSIONS.MANAGE_BOOKINGS),
  validate(confirmBookingSchema),
  (req, res, next) => bookingController.confirm(req, res, next)
);

router.patch(
  "/:id/cancel",
  requirePermission(STAFF_PERMISSIONS.MANAGE_BOOKINGS),
  validate(cancelBookingSchema),
  (req, res, next) => bookingController.cancel(req, res, next)
);

router.patch(
  "/:id/hold",
  requirePermission(STAFF_PERMISSIONS.MANAGE_BOOKINGS),
  validate(extendHoldSchema),
  (req, res, next) => bookingController.extendHold(req, res, next)
);

router.post(
  "/block-date",
  requirePermission(STAFF_PERMISSIONS.MANAGE_CALENDAR),
  validate(blockDateSchema),
  (req, res, next) => bookingController.blockDate(req, res, next)
);

router.delete(
  "/block-date/:id",
  requirePermission(STAFF_PERMISSIONS.MANAGE_CALENDAR),
  (req, res, next) => bookingController.unblockDate(req, res, next)
);

export default router;
