import { z } from "zod";
import { OwnerStatus } from "@prisma/client";

const ownerStatusEnum = z.enum([OwnerStatus.APPROVED, OwnerStatus.BLOCKED]);

export const createOwnerSchema = z.object({
  name: z.string().min(2, "Name is required").max(100),
  email: z.string().email("Invalid email").toLowerCase().trim(),
  phone: z.string().min(7, "Phone is required").max(20),
  password: z
    .string()
    .min(8, "Password must be at least 8 characters")
    .regex(/[A-Za-z]/, "Must contain letters")
    .regex(/[0-9]/, "Must contain numbers"),
  status: ownerStatusEnum.default(OwnerStatus.APPROVED),
});

export const updateOwnerSchema = z.object({
  name: z.string().min(2).max(100).optional(),
  email: z.string().email().toLowerCase().trim().optional(),
  phone: z.string().min(7).max(20).optional(),
  status: ownerStatusEnum.optional(),
});

export const updateOwnerStatusSchema = z.object({
  status: ownerStatusEnum,
});

export const lifetimeAccessSchema = z.object({
  enabled: z.boolean({ required_error: "Choose ON or OFF" }),
  notes: z.string().trim().max(500, "Notes are too long").optional().nullable(),
});
