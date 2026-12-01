import { z } from "zod";
import { PaymentMethod } from "@prisma/client";

export const createPaymentSchema = z.object({
  bookingId: z.string().uuid("Valid Booking ID is required"),
  amount: z.coerce.number().positive("Payment amount must be greater than zero"),
  method: z.nativeEnum(PaymentMethod).default(PaymentMethod.CASH),
  transactionReference: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
  paymentDate: z.string().optional().nullable(),
});

export const waiveRemainingSchema = z.object({
  bookingId: z.string().uuid("Valid Booking ID is required"),
  amount: z.coerce.number().positive("Waive amount must be greater than zero").optional(),
  reason: z.string().trim().min(2, "Waive reason is required (e.g., Customer Discount)"),
});
