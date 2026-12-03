import { z } from "zod";
import { ALL_STAFF_PERMISSIONS } from "../utils/permissions.js";

const permissionEnum = z.enum(ALL_STAFF_PERMISSIONS as [string, ...string[]]);

// NOTE: the `validate` middleware parses `req.body` directly, so these schemas
// describe the body itself (not `{ body: ... }`).

export const createStaffSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100),
  email: z.string().trim().toLowerCase().email("Valid email address is required"),
  phone: z.string().trim().max(30).optional().or(z.literal("")),
  password: z.string().min(6, "Password must be at least 6 characters").max(100),
  permissions: z.array(permissionEnum).default([]),
  isActive: z.boolean().optional().default(true),
});

export const updateStaffSchema = z.object({
  name: z.string().trim().min(2, "Name must be at least 2 characters").max(100).optional(),
  email: z.string().trim().toLowerCase().email("Valid email address is required").optional(),
  phone: z.string().trim().max(30).optional().nullable(),
  permissions: z.array(permissionEnum).optional(),
  isActive: z.boolean().optional(),
});

export const updateStaffStatusSchema = z.object({
  isActive: z.boolean(),
});

export const resetStaffPasswordSchema = z.object({
  newPassword: z.string().min(6, "New password must be at least 6 characters").max(100),
});
