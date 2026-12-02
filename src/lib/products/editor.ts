import { z } from "zod";

import { SLUG_MAX, SLUG_PATTERN } from "@/lib/text/slug";

import {
  MAX_OPTIONS,
  MAX_VALUES_PER_OPTION,
  MAX_VARIANTS,
  cleanOptions,
  combinationCount,
  variantKey,
} from "./variants";

/**
 * What the product editor submits. Prices are integer minor units of the base
 * currency (the browser converts what was typed); the server re-validates all
 * of it here and never trusts derived fields such as priceMin/Max.
 */
export const PRODUCT_STATUSES = ["DRAFT", "ACTIVE", "ARCHIVED"] as const;
export type ProductStatusValue = (typeof PRODUCT_STATUSES)[number];

const MAX_CENTS = 100_000_000; // 1,000,000.00 in a 2-decimal currency
const cents = z
  .number()
  .int("Must be a whole amount.")
  .min(0, "Can't be negative.")
  .max(MAX_CENTS, "Too large.");
const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters.`)
    .nullable()
    .transform((v) => v || null);

export const variantInputSchema = z
  .object({
    id: z.string().min(1).optional(),
    optionValues: z.record(z.string(), z.string().trim().min(1).max(60)),
    sku: optionalText(64),
    barcode: optionalText(64),
    priceCents: cents,
    compareAtPriceCents: cents.nullable(),
    costCents: cents.nullable(),
    weightGrams: z.number().int().min(0).max(1_000_000).nullable(),
    stock: z.number().int().min(0, "Can't be negative.").max(1_000_000),
    imageMediaId: z.string().min(1).nullable(),
  })
  .superRefine((v, ctx) => {
    if (v.compareAtPriceCents !== null && v.compareAtPriceCents <= v.priceCents) {
      ctx.addIssue({
        code: "custom",
        path: ["compareAtPriceCents"],
        message: "Compare-at price must be higher than the price (or empty).",
      });
    }
  });

export const productInputSchema = z
  .object({
    id: z.string().min(1).optional(),
    title: z.string().trim().min(1, "Enter a title.").max(200),
    slug: z
      .string()
      .trim()
      .max(SLUG_MAX)
      .regex(SLUG_PATTERN, "Use lowercase letters, numbers and hyphens (e.g. linen-shirt)."),
    descriptionHtml: z.string().max(100_000, "The description is too long."),
    status: z.enum(PRODUCT_STATUSES),
    publishAt: z.iso.datetime({ offset: true }).nullable(),
    categoryId: z.string().min(1).nullable(),
    collectionIds: z.array(z.string().min(1)).max(100),
    tags: z.array(z.string().trim().min(1).max(40)).max(30),
    seoTitle: optionalText(70),
    seoDescription: optionalText(160),
    lowStockThreshold: z.number().int().min(0).max(100_000),
    allowBackorder: z.boolean(),
    options: z
      .array(
        z.object({
          name: z.string().trim().min(1, "Name the option.").max(40),
          values: z
            .array(z.string().trim().min(1).max(60))
            .min(1, "Add at least one value.")
            .max(MAX_VALUES_PER_OPTION),
        }),
      )
      .max(MAX_OPTIONS, `Up to ${MAX_OPTIONS} options.`),
    variants: z
      .array(variantInputSchema)
      .min(1, "A product needs at least one variant.")
      .max(MAX_VARIANTS),
    images: z
      .array(z.object({ mediaId: z.string().min(1), alt: optionalText(200) }))
      .max(50, "Up to 50 images."),
  })
  .superRefine((p, ctx) => {
    const options = cleanOptions(p.options);
    if (options.length !== p.options.length) {
      ctx.addIssue({ code: "custom", path: ["options"], message: "Option names must be unique." });
      return;
    }
    if (combinationCount(options) > MAX_VARIANTS) {
      ctx.addIssue({
        code: "custom",
        path: ["options"],
        message: `Too many combinations (max ${MAX_VARIANTS}).`,
      });
    }
    const keys = new Set<string>();
    const skus = new Set<string>();
    const mediaIds = new Set(p.images.map((i) => i.mediaId));
    p.variants.forEach((v, i) => {
      const names = Object.keys(v.optionValues);
      const valid =
        names.length === options.length &&
        options.every((o) => o.values.includes(v.optionValues[o.name] ?? ""));
      if (!valid) {
        ctx.addIssue({
          code: "custom",
          path: ["variants", i],
          message: "Variant doesn't match the options.",
        });
      }
      const key = variantKey(options, v.optionValues);
      if (keys.has(key))
        ctx.addIssue({ code: "custom", path: ["variants", i], message: "Duplicate variant." });
      keys.add(key);
      if (v.sku) {
        if (skus.has(v.sku.toLowerCase())) {
          ctx.addIssue({
            code: "custom",
            path: ["variants", i, "sku"],
            message: "SKU used twice.",
          });
        }
        skus.add(v.sku.toLowerCase());
      }
      if (v.imageMediaId && !mediaIds.has(v.imageMediaId)) {
        ctx.addIssue({
          code: "custom",
          path: ["variants", i, "imageMediaId"],
          message: "Pick one of the product's images.",
        });
      }
    });
    if (new Set(p.images.map((i) => i.mediaId)).size !== p.images.length) {
      ctx.addIssue({ code: "custom", path: ["images"], message: "The same image is added twice." });
    }
    if (p.status === "ACTIVE" && p.variants.every((v) => v.priceCents === 0)) {
      ctx.addIssue({
        code: "custom",
        path: ["variants", 0, "priceCents"],
        message: "Set a price before publishing.",
      });
    }
  });

export type ProductInput = z.output<typeof productInputSchema>;

/** Unique, trimmed tags (case-insensitive), from a comma-separated string. */
export function parseTags(input: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const raw of input.split(",")) {
    const tag = raw.trim().replace(/\s+/g, " ");
    if (tag && !seen.has(tag.toLowerCase())) {
      seen.add(tag.toLowerCase());
      tags.push(tag);
    }
  }
  return tags;
}

/** Zod issues → { "variants.0.sku": "message" } for showing next to fields. */
export function issuesByPath(error: z.ZodError): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.join(".") || "form";
    out[key] ??= issue.message;
  }
  return out;
}

/** "Live", "Scheduled", "Draft" or "Archived" as shown in admin tables. */
export function visibilityLabel(
  status: ProductStatusValue,
  publishAt: Date | null,
  now = new Date(),
): string {
  if (status === "DRAFT") return "Draft";
  if (status === "ARCHIVED") return "Archived";
  return publishAt && publishAt > now ? "Scheduled" : "Active";
}
