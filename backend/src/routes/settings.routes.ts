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

router.post("/test-email", async (req, res, next) => {
  try {
    const { verifyMailer, sendMail, adminNotifyAddress } = await import("../utils/mailer.js");
    const status = await verifyMailer();
    if (!status.ok) {
      res.status(400).json({ success: false, message: `Email is not working: ${status.message}` });
      return;
    }
    const to = adminNotifyAddress();
    const ok = await sendMail({
      to,
      subject: "Test email from Chamkani Gathering Hall",
      html: "<p>Your email settings work. Welcome, trial-reminder and new-owner alert emails will be delivered from this address.</p>",
      text: "Your email settings work.",
      template: "TEST_EMAIL",
      userId: req.user?.userId,
    });
    if (!ok) {
      res.status(502).json({ success: false, message: "Sending failed. Check the server log for the reason." });
      return;
    }
    res.json({ success: true, message: `Test email sent to ${to}`, data: { to } });
  } catch (err) {
    next(err);
  }
});

router.get("/commission", (req, res, next) => settingsController.getCommission(req, res, next));
router.put(
  "/commission",
  validate(updateCommissionSchema),
  (req, res, next) => settingsController.updateCommission(req, res, next)
);

export default router;
