/**
 * Validation for auth and account forms. Shared by server actions (the source of
 * truth) and client forms (for instant feedback).
 */
import { z } from "zod";

import { COUNTRY_CODES, isKnownRegion, REGIONS } from "./countries";
import { PASSWORD_MAX, PASSWORD_MIN } from "./limits";

export { PASSWORD_MAX, PASSWORD_MIN };

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email("Enter a valid email address.").max(254));

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN, `Use at least ${PASSWORD_MIN} characters.`)
  .max(PASSWORD_MAX, `Use at most ${PASSWORD_MAX} characters.`);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((v) => (v === "" ? null : v))
    .nullable()
    .optional()
    .transform((v) => v ?? null);

const checkbox = z
  .union([z.literal("on"), z.literal("true"), z.literal(""), z.boolean(), z.null()])
  .optional()
  .transform((v) => v === "on" || v === "true" || v === true);

export const signInSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Enter your password.").max(PASSWORD_MAX),
});

export const signUpSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(100),
  email: emailSchema,
  password: passwordSchema,
  marketingConsent: checkbox,
});

export const passwordResetRequestSchema = z.object({ email: emailSchema });

export const passwordResetSchema = z
  .object({
    token: z.string().min(20).max(200),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.password === d.confirmPassword, {
    message: "Passwords don't match.",
    path: ["confirmPassword"],
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().max(PASSWORD_MAX).optional().default(""),
    newPassword: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((d) => d.newPassword === d.confirmPassword, {
    message: "Passwords don't match.",
    path: ["confirmPassword"],
  });

export const profileSchema = z.object({
  name: z.string().trim().min(1, "Enter your name.").max(100),
  phone: optionalText(40),
  marketingConsent: checkbox,
});

const addressFields = {
  firstName: z.string().trim().min(1, "Required.").max(80),
  lastName: z.string().trim().min(1, "Required.").max(80),
  company: optionalText(120),
  line1: z.string().trim().min(1, "Required.").max(200),
  line2: optionalText(200),
  city: z.string().trim().min(1, "Required.").max(120),
  region: optionalText(80),
  postalCode: z.string().trim().min(1, "Required.").max(20),
  country: z.enum(COUNTRY_CODES, "Choose a country."),
  phone: optionalText(40),
};

/** Countries with a known subdivision list need one of its codes (tax depends on it). */
function requireKnownRegion(a: { country: string; region: string | null }, ctx: z.RefinementCtx) {
  if (REGIONS[a.country as keyof typeof REGIONS] && !isKnownRegion(a.country, a.region)) {
    ctx.addIssue({ code: "custom", path: ["region"], message: "Choose a state or province." });
  }
}

export const addressSchema = z
  .object({ ...addressFields, isDefaultShipping: checkbox, isDefaultBilling: checkbox })
  .superRefine(requireKnownRegion);

export type AddressInput = z.output<typeof addressSchema>;

/** An address typed (or picked) at checkout. Same rules as the address book. */
export const checkoutAddressSchema = z.object(addressFields).superRefine(requireKnownRegion);

export type CheckoutAddress = z.output<typeof checkoutAddressSchema>;

/** First message per field, for showing next to inputs. */
export type FieldErrors = Partial<Record<string, string>>;

export function fieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    out[key] ??= issue.message;
  }
  return out;
}

/**
 * Only allow redirects back into this site (no `//evil.com`, no `https://…`),
 * so `?callbackUrl=` can't be used to bounce users to a phishing page.
 */
export function safeCallbackUrl(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f]/.test(value)) return fallback;
  return value;
}

/** Address snapshot stored on orders (`Order.shippingAddress` / `billingAddress`). */
export const orderAddressSchema = z.object({
  firstName: z.string(),
  lastName: z.string(),
  company: z.string().nullish(),
  line1: z.string(),
  line2: z.string().nullish(),
  city: z.string(),
  region: z.string().nullish(),
  postalCode: z.string(),
  country: z.string(),
  phone: z.string().nullish(),
});
export type OrderAddress = z.infer<typeof orderAddressSchema>;
