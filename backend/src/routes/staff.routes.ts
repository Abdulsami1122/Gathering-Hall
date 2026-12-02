import { Router } from "express";
import { staffController } from "../controllers/staff.controller.js";
import { authenticate, requirePermission, requireRole } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import {
  createStaffSchema,
  resetStaffPasswordSchema,
  updateStaffSchema,
  updateStaffStatusSchema,
} from "../validators/staff.validator.js";
import { STAFF_PERMISSIONS } from "../utils/permissions.js";

const router = Router();

router.use(
  authenticate,
  requireRole(["HALL_OWNER", "STAFF"]),
  requirePermission(STAFF_PERMISSIONS.MANAGE_STAFF)
);

router.get("/", (req, res, next) => staffController.list(req, res, next));
router.post("/", validate(createStaffSchema), (req, res, next) =>
  staffController.create(req, res, next)
);
router.put("/:id", validate(updateStaffSchema), (req, res, next) =>
  staffController.update(req, res, next)
);
router.patch("/:id/status", validate(updateStaffStatusSchema), (req, res, next) =>
  staffController.updateStatus(req, res, next)
);
router.patch("/:id/password", validate(resetStaffPasswordSchema), (req, res, next) =>
  staffController.resetPassword(req, res, next)
);
router.delete("/:id", (req, res, next) => staffController.remove(req, res, next));

export default router;
