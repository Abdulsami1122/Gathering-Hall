import { Router } from "express";
import { Role } from "@prisma/client";
import { authenticate, requireRole } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { apiSuccess } from "../utils/apiResponse.js";
import { ownerPaymentService } from "../services/ownerPayment.service.js";
import { createOwnerPaymentSchema } from "../validators/ownerPayment.validator.js";

const router = Router();

// Only the Super Admin tracks what owners pay.
router.use(authenticate, requireRole([Role.SUPER_ADMIN]));

router.get("/summary", async (_req, res, next) => {
  try {
    apiSuccess(res, { summary: await ownerPaymentService.summary() });
  } catch (err) {
    next(err);
  }
});

router.get("/", async (req, res, next) => {
  try {
    const ownerId = typeof req.query.ownerId === "string" ? req.query.ownerId : undefined;
    const limit = req.query.limit ? parseInt(String(req.query.limit), 10) : undefined;
    apiSuccess(res, { payments: await ownerPaymentService.list({ ownerId, limit }) });
  } catch (err) {
    next(err);
  }
});

router.post("/", validate(createOwnerPaymentSchema), async (req, res, next) => {
  try {
    const payment = await ownerPaymentService.create(req.body, req.user!.userId);
    apiSuccess(res, { payment }, "Payment recorded", 201);
  } catch (err) {
    next(err);
  }
});

router.delete("/:id", async (req, res, next) => {
  try {
    await ownerPaymentService.remove(String(req.params.id), req.user!.userId);
    apiSuccess(res, null, "Payment record deleted");
  } catch (err) {
    next(err);
  }
});

export default router;
