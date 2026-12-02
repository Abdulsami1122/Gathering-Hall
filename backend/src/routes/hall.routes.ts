import { Router } from "express";
import { hallController } from "../controllers/hall.controller.js";
import { authenticate, requirePermission, requireRole } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { createHallSchema, updateHallSchema, updateHallStatusSchema } from "../validators/hall.validator.js";
import { STAFF_PERMISSIONS } from "../utils/permissions.js";

const router = Router();

router.use(authenticate);

router.post(
  "/",
  requireRole(["SUPER_ADMIN", "HALL_OWNER", "STAFF"]),
  requirePermission(STAFF_PERMISSIONS.MANAGE_HALL_SETTINGS),
  validate(createHallSchema),
  (req, res, next) => hallController.create(req, res, next)
);

router.get(
  "/",
  requireRole(["SUPER_ADMIN", "HALL_OWNER", "STAFF"]),
  (req, res, next) => hallController.getAll(req, res, next)
);

router.get(
  "/:id",
  requireRole(["SUPER_ADMIN", "HALL_OWNER", "STAFF"]),
  (req, res, next) => hallController.getById(req, res, next)
);

router.put(
  "/:id",
  requireRole(["SUPER_ADMIN", "HALL_OWNER", "STAFF"]),
  requirePermission(STAFF_PERMISSIONS.MANAGE_HALL_SETTINGS),
  validate(updateHallSchema),
  (req, res, next) => hallController.update(req, res, next)
);

router.delete(
  "/:id",
  requireRole(["SUPER_ADMIN", "HALL_OWNER"]),
  (req, res, next) => hallController.delete(req, res, next)
);

// Super Admin, Hall Owner, or authorized Staff can update hall status (Enable / Disable)
router.patch(
  "/:id/status",
  requireRole(["SUPER_ADMIN", "HALL_OWNER", "STAFF"]),
  requirePermission(STAFF_PERMISSIONS.MANAGE_HALL_SETTINGS),
  validate(updateHallStatusSchema),
  (req, res, next) => hallController.updateStatus(req, res, next)
);

export default router;
