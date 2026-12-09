import { Router } from "express";
import { ownerController } from "../controllers/owner.controller.js";
import { authenticate, requireRole } from "../middlewares/auth.middleware.js";
import { validate } from "../middlewares/validate.middleware.js";
import { createOwnerSchema, updateOwnerSchema, updateOwnerStatusSchema, lifetimeAccessSchema } from "../validators/owner.validator.js";
import { Role } from "@prisma/client";

const router = Router();

// Only Super Admin can manage Hall Owners
router.use(authenticate, requireRole([Role.SUPER_ADMIN]));

router.post("/", validate(createOwnerSchema), (req, res, next) =>
  ownerController.create(req, res, next)
);

router.get("/", (req, res, next) => ownerController.getAll(req, res, next));
// Must be registered before "/:id" so these are not treated as an id.
router.get("/recycle-bin", (req, res, next) => ownerController.getRecycleBin(req, res, next));
router.get("/summary", (req, res, next) => ownerController.getAccessSummary(req, res, next));
router.get("/:id", (req, res, next) => ownerController.getById(req, res, next));

router.put("/:id", validate(updateOwnerSchema), (req, res, next) =>
  ownerController.update(req, res, next)
);

router.patch("/:id/status", validate(updateOwnerStatusSchema), (req, res, next) =>
  ownerController.updateStatus(req, res, next)
);

router.post("/:id/reset-password", (req, res, next) =>
  ownerController.resetPassword(req, res, next)
);


router.patch("/:id/lifetime-access", validate(lifetimeAccessSchema), (req, res, next) =>
  ownerController.setLifetimeAccess(req, res, next)
);
router.delete("/:id", (req, res, next) => ownerController.remove(req, res, next));
router.post("/:id/restore", (req, res, next) => ownerController.restore(req, res, next));
router.delete("/:id/permanent", (req, res, next) => ownerController.purge(req, res, next));

export default router;
