import { z } from "zod";

export const updateCommissionSchema = z.object({
  rate: z.coerce
    .number()
    .min(0, "Commission rate cannot be negative")
    .max(100, "Commission rate cannot exceed 100%"),
});

export const updateSystemSettingsSchema = z.object({
  platformName: z.string().trim().min(1, "Platform name is required").max(150).optional(),
  supportPhone: z.string().trim().max(50).optional().default(""),
  supportWhatsApp: z.string().trim().max(50).optional().default(""),
  supportEmail: z
    .union([z.string().trim().email("Please enter a valid support email"), z.literal("")])
    .optional()
    .default(""),
  maintenanceMode: z.boolean().optional(),
  instantHallApproval: z.boolean().optional(),
  minPasswordLength: z.coerce.number().int().min(6).max(24).optional(),
  sessionTimeoutDays: z.coerce.number().int().min(1).max(90).optional(),
});
