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

export const createRefundSchema = z.object({
  bookingId: z.string().uuid("Valid Booking ID is required"),
  amount: z.coerce.number().positive("Refund amount must be greater than zero"),
  method: z
    .enum(["CASH", "BANK_TRANSFER", "JAZZCASH", "EASYPAISA", "CHEQUE", "ONLINE", "CARD", "OTHER"])
    .default("CASH"),
  refundDate: z.string().optional().nullable(),
  referenceNumber: z.string().optional().nullable(),
  reason: z.string().trim().min(2, "Refund / cancellation reason is required"),
  status: z.enum(["PENDING", "COMPLETED"]).default("COMPLETED"),
  notes: z.string().optional().nullable(),
});

export const completeRefundSchema = z.object({
  refundDate: z.string().optional().nullable(),
  referenceNumber: z.string().optional().nullable(),
});
