import { z } from "zod";

import { FONT_KEYS } from "./fonts";

/**
 * The brand schema is the single contract for everything that makes a store
 * look like *that* store. It validates:
 *   - `brand.config.ts` (developer defaults), and
 *   - `StoreSettings.brandOverrides` (admin edits stored in the DB), via
 *     `brandOverridesSchema`, a deep-partial version of the same shape.
 */

const hexColor = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, "Use a 6-digit hex color, e.g. #1a2b3c")
  .transform((value) => value.toLowerCase());

/** Site-relative path ("/brand/logo.svg") or absolute http(s) URL. */
const assetPath = z
  .string()
  .min(1)
  .refine((value) => value.startsWith("/") || /^https?:\/\//.test(value), {
    message: 'Use a path starting with "/" or an http(s) URL',
  });

const optionalUrl = z.url({ protocol: /^https?$/ }).optional();

const currencyCode = z.string().regex(/^[A-Z]{3}$/, "Use an ISO 4217 code, e.g. USD");

const locale = z.string().refine(
  (value) => {
    try {
      return Intl.NumberFormat.supportedLocalesOf(value).length > 0;
    } catch {
      return false;
    }
  },
  { message: "Use a valid BCP 47 locale, e.g. en-US" },
);

export const colorsSchema = z.object({
  primary: hexColor,
  secondary: hexColor,
  accent: hexColor,
  background: hexColor,
  foreground: hexColor,
  muted: hexColor,
  destructive: hexColor,
});

export const logoSchema = z.object({
  /** Main logo, used on light backgrounds (header, emails, invoices). */
  default: assetPath,
  /** Optional variant for dark backgrounds (footer, dark hero). */
  inverse: assetPath.optional(),
  /** Square mark for small spaces (admin sidebar, social previews). */
  mark: assetPath.optional(),
  alt: z.string().min(1).optional(),
});

export const fontsSchema = z.object({
  heading: z.enum(FONT_KEYS),
  body: z.enum(FONT_KEYS),
});

export const currencySchema = z.object({
  /** Base currency: costs, analytics and reports are in this currency. */
  base: currencyCode,
  locale,
});

export const contactSchema = z.object({
  email: z.email(),
  phone: z.string().optional(),
  address: z.string().optional(),
});

export const socialSchema = z.object({
  instagram: optionalUrl,
  facebook: optionalUrl,
  x: optionalUrl,
  tiktok: optionalUrl,
  youtube: optionalUrl,
  pinterest: optionalUrl,
  linkedin: optionalUrl,
});

export const seoSchema = z.object({
  /** `%s` is replaced by the page title, e.g. "%s | Acme". */
  titleTemplate: z.string().includes("%s", { message: 'Must contain "%s"' }),
  defaultTitle: z.string().min(1),
  description: z.string().min(1).max(300),
  ogImage: assetPath.optional(),
  twitterHandle: z
    .string()
    .regex(/^@\w{1,15}$/)
    .optional(),
});

export const announcementSchema = z.object({
  enabled: z.boolean(),
  text: z.string().max(200),
  href: z.string().optional(),
});

export const featuresSchema = z.object({
  reviews: z.boolean(),
  wishlist: z.boolean(),
  coupons: z.boolean(),
  guestCheckout: z.boolean(),
});

const paymentMethodDefaults = z.object({
  enabled: z.boolean(),
  instructions: z.string().optional(),
});

/**
 * Payment defaults are only used to SEED the `PaymentMethodSetting` table.
 * At runtime the DB is the source of truth (the owner toggles methods in
 * Settings → Payments), so these are not part of the admin overrides.
 */
export const paymentsSchema = z.object({
  stripe: paymentMethodDefaults,
  cashOnDelivery: paymentMethodDefaults,
  bankTransfer: paymentMethodDefaults,
});

export const brandSchema = z.object({
  name: z.string().min(1).max(60),
  tagline: z.string().max(120),
  logo: logoSchema,
  favicon: assetPath,
  colors: colorsSchema,
  fonts: fontsSchema,
  /** Base corner radius in rem (0 = square, 1.5 = very round). */
  radius: z.number().min(0).max(1.5),
  currency: currencySchema,
  contact: contactSchema,
  social: socialSchema,
  seo: seoSchema,
  announcement: announcementSchema,
  features: featuresSchema,
  payments: paymentsSchema,
});

export type BrandConfig = z.output<typeof brandSchema>;
export type BrandConfigInput = z.input<typeof brandSchema>;

/**
 * What the admin can override at runtime: every key optional, nested objects
 * partial. `payments` is excluded (see `paymentsSchema`).
 */
export const brandOverridesSchema = z.object({
  name: brandSchema.shape.name.optional(),
  tagline: brandSchema.shape.tagline.optional(),
  logo: logoSchema.partial().optional(),
  favicon: assetPath.optional(),
  colors: colorsSchema.partial().optional(),
  fonts: fontsSchema.partial().optional(),
  radius: brandSchema.shape.radius.optional(),
  currency: currencySchema.partial().optional(),
  contact: contactSchema.partial().optional(),
  social: socialSchema.partial().optional(),
  seo: seoSchema.partial().optional(),
  announcement: announcementSchema.partial().optional(),
  features: featuresSchema.partial().optional(),
});

export type BrandOverrides = z.input<typeof brandOverridesSchema>;

/** Identity helper that gives `brand.config.ts` full type-checking and autocomplete. */
export function defineBrand(config: BrandConfigInput): BrandConfigInput {
  return config;
}
