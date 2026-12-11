import { z } from "zod";

/**
 * Strips null bytes and control characters (preserving newlines/tabs when allowed)
 * and trims surrounding whitespace.
 */
export function sanitizeText(input: string, allowNewlines = false): string {
  const withoutNulls = input.replace(/\0/g, "");
  const cleaned = allowNewlines
    ? withoutNulls.replace(/[\x01-\x08\x0B\x0C\x0E-\x1F\x7F]/g, "")
    : withoutNulls.replace(/[\x00-\x1F\x7F]/g, " ");
  return cleaned.trim();
}

export const usernameSchema = z
  .string()
  .trim()
  .min(3, "Username must be at least 3 characters.")
  .max(64, "Username must be at most 64 characters.")
  .refine((val) => !/\s/.test(val), {
    message: "Username cannot contain spaces.",
  });

export const passwordSchema = z
  .string()
  .min(8, "Password must be at least 8 characters.")
  .max(128, "Password must be at most 128 characters.")
  .refine((val) => /[A-Z]/.test(val), {
    message: "Password must include at least 1 uppercase letter.",
  })
  .refine((val) => /[a-z]/.test(val), {
    message: "Password must include at least 1 lowercase letter.",
  })
  .refine((val) => /[0-9]/.test(val), {
    message: "Password must include at least 1 number.",
  })
  .refine((val) => /[^A-Za-z0-9]/.test(val), {
    message: "Password must include at least 1 special character.",
  });

export const loginSchema = z.object({
  username: usernameSchema,
  password: passwordSchema,
});

export const updateCredentialsSchema = z
  .object({
    currentPassword: z.string().min(1, "Current password is required."),
    newUsername: usernameSchema.optional(),
    newPassword: passwordSchema.optional(),
  })
  .refine((data) => Boolean(data.newUsername || data.newPassword), {
    message: "Provide a new username or new password to update.",
  });

export const challanDateSchema = z
  .string()
  .trim()
  .regex(/^\d{2}-\d{2}-\d{4}$/, "Date must be in DD-MM-YYYY format.")
  .refine((val) => {
    const [dd, mm, yyyy] = val.split("-").map(Number);
    const d = new Date(yyyy, mm - 1, dd);
    return (
      d.getFullYear() === yyyy &&
      d.getMonth() === mm - 1 &&
      d.getDate() === dd
    );
  }, "Invalid calendar date.");

/**
 * Accepts either pure digits (e.g. "2274") or "R-2274", and normalizes to digits-only
 * or formatted "R-<digits>".
 */
export function extractPcDigits(raw: string): string {
  const cleaned = sanitizeText(raw);
  const withoutPrefix = cleaned.replace(/^R-/i, "");
  return withoutPrefix;
}

/**
 * Ensures optional Line 2 item descriptions are wrapped in a single pair of parentheses
 * when non-empty (e.g. "18Plats,2Buckets" -> "(18Plats,2Buckets)"), and "" when empty.
 */
export function formatParenthesizedDescription(raw: string): string {
  const cleaned = sanitizeText(raw, false);
  const inner = cleaned.replace(/^\(+|\)+$/g, "").trim();
  return inner.length > 0 ? `(${inner})` : "";
}

export const challanItemInputSchema = z.object({
  itemName: z
    .string()
    .transform((v) => sanitizeText(v, false))
    .refine((v) => v.length >= 1, "Item name is required.")
    .refine((v) => v.length <= 200, "Item name is too long."),
  itemDescription: z
    .string()
    .optional()
    .default("")
    .transform((v) => formatParenthesizedDescription(v))
    .refine((v) => v.length <= 250, "Description is too long."),
  pcDigits: z
    .string()
    .transform((v) => extractPcDigits(v))
    .refine(
      (v) => /^\d{1,12}$/.test(v),
      "PC NO. must contain numbers only (after R-)."
    ),
  quantity: z.coerce
    .number()
    .int("Quantity must be a whole number.")
    .min(1, "Quantity must be at least 1.")
    .max(1_000_000_000, "Quantity is too large."),
});

export const createChallanSchema = z.object({
  challanDate: challanDateSchema.optional(),
  partyName: z
    .string()
    .transform((v) => sanitizeText(v, false).toUpperCase())
    .refine((v) => v.length >= 1, "Party name is required.")
    .refine((v) => v.length <= 200, "Party name is too long."),
  partyAddress: z
    .string()
    .transform((v) => sanitizeText(v, true))
    .refine((v) => v.length >= 1, "Party address is required.")
    .refine((v) => v.length <= 800, "Party address is too long."),
  vehicleNumber: z
    .string()
    .transform((v) => sanitizeText(v, false).toUpperCase())
    .refine((v) => v.length >= 1, "Vehicle number / details are required.")
    .refine((v) => v.length <= 120, "Vehicle number / details too long."),
  partyChallanNo: z
    .string()
    .transform((v) => sanitizeText(v, false).toUpperCase())
    .refine((v) => v.length >= 1, "Party Challan no. is required.")
    .refine((v) => v.length <= 120, "Party Challan no. is too long."),
  items: z
    .array(challanItemInputSchema)
    .min(1, "At least one item row is required.")
    .max(100, "Maximum 100 items per challan."),
});

export const updateChallanSchema = createChallanSchema.extend({
  challanDate: challanDateSchema.optional(),
});
