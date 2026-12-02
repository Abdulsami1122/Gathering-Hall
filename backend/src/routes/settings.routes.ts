import { Router } from "express";
import { settingsController } from "../controllers/settings.controller.js";
import { authenticate, requireRole } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { updateCommissionSchema, updateSystemSettingsSchema } from "../validators/settings.validator.js";
import { Role } from "@prisma/client";

const router = Router();

// Public support contact details shown on login/signup page
router.get("/support", (req, res, next) => settingsController.getPublicSupport(req, res, next));

router.use(authenticate, requireRole([Role.SUPER_ADMIN]));

router.get("/system", (req, res, next) => settingsController.getSystemSettings(req, res, next));
router.put(
  "/system",
  validate(updateSystemSettingsSchema),
  (req, res, next) => settingsController.updateSystemSettings(req, res, next)
);

router.get("/commission", (req, res, next) => settingsController.getCommission(req, res, next));
router.put(
  "/commission",
  validate(updateCommissionSchema),
  (req, res, next) => settingsController.updateCommission(req, res, next)
);

export default router;
