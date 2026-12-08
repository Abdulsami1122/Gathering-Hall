import { z } from "zod";

// NOTE: `validate` parses req.body directly, so these describe the body itself.
const base = {
  name: z.string().trim().min(2, "Plan name must be at least 2 characters").max(60),
  billingCycle: z.enum(["MONTHLY", "YEARLY", "ONE_TIME"], {
    errorMap: () => ({ message: "Billing must be Monthly, Yearly or One-time" }),
  }),
  price: z.coerce
    .number({ invalid_type_error: "Enter a price" })
    .min(0, "Price cannot be negative")
    .max(100_000_000, "Price is too large")
    .transform((n) => Math.round(n * 100) / 100),
  description: z.string().trim().max(300, "Description is too long").optional().nullable(),
  features: z.array(z.string().trim().max(120, "A feature is too long")).max(20, "At most 20 features").optional(),
  isActive: z.boolean().optional(),
  isPopular: z.boolean().optional(),
  sortOrder: z.coerce.number().int().min(0).max(999).optional(),
  tagline: z.string().trim().max(80, "Short line is too long").optional().nullable(),
  whatsappNumber: z
    .union([
      z
        .string()
        .trim()
        .regex(/^\+?[0-9][0-9\s-]{6,19}$/, "Enter a valid WhatsApp number, e.g. +92 300 1234567"),
      z.literal(""),
    ])
    .optional()
    .nullable(),
  isCustomPrice: z.boolean().optional(),
  showTrial: z.boolean().optional(),
};

export const createPlanSchema = z.object(base);
export const updatePlanSchema = z.object(base).partial();
