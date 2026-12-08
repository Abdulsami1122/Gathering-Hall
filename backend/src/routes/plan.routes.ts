import { Router } from "express";
import { Role } from "@prisma/client";
import { authenticate, requireRole } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { apiSuccess } from "../utils/apiResponse.js";
import { planService } from "../services/plan.service.js";
import { createPlanSchema, updatePlanSchema } from "../validators/plan.validator.js";

const router = Router();

// Public: active plans shown on the sign-in page ("View plans")
router.get("/", async (_req, res, next) => {
  try {
    apiSuccess(res, { plans: await planService.listPublic() });
  } catch (err) {
    next(err);
  }
});

// Super Admin management
router.get("/all", authenticate, requireRole([Role.SUPER_ADMIN]), async (_req, res, next) => {
  try {
    apiSuccess(res, { plans: await planService.listAll() });
  } catch (err) {
    next(err);
  }
});

router.post("/", authenticate, requireRole([Role.SUPER_ADMIN]), validate(createPlanSchema), async (req, res, next) => {
  try {
    apiSuccess(res, { plan: await planService.create(req.body, req.user!.userId) }, "Plan created", 201);
  } catch (err) {
    next(err);
  }
});

router.put("/:id", authenticate, requireRole([Role.SUPER_ADMIN]), validate(updatePlanSchema), async (req, res, next) => {
  try {
    apiSuccess(res, { plan: await planService.update(String(req.params.id), req.body, req.user!.userId) }, "Plan updated");
  } catch (err) {
    next(err);
  }
});

router.delete("/:id", authenticate, requireRole([Role.SUPER_ADMIN]), async (req, res, next) => {
  try {
    await planService.remove(String(req.params.id), req.user!.userId);
    apiSuccess(res, null, "Plan deleted");
  } catch (err) {
    next(err);
  }
});

export default router;
