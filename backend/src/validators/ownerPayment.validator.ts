import { z } from "zod";

// NOTE: `validate` parses req.body directly, so this describes the body itself.
export const createOwnerPaymentSchema = z.object({
  ownerId: z.string().min(1, "Please select an owner"),
  amount: z.coerce
    .number({ invalid_type_error: "Enter the amount paid" })
    .positive("Amount must be greater than 0")
    .max(1_000_000_000, "Amount is too large")
    .transform((n) => Math.round(n * 100) / 100),
  paidOn: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be YYYY-MM-DD")
    .optional(),
  note: z.string().trim().max(300, "Note is too long").optional(),
});
