import { z } from "zod";

import { collectionRulesSchema, type CollectionRules } from "./collection-rules";

/**
 * Validation and tree helpers for editing categories and collections. Pure,
 * shared by the editors and the server.
 */

const slugSchema = z
  .string()
  .trim()
  .min(1, "Enter a URL handle.")
  .max(80, "Keep it under 80 characters.")
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers and dashes.");

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters.`)
    .transform((v) => (v === "" ? null : v))
    .nullable();

const imageUrlSchema = z
  .string()
  .trim()
  .max(1000)
  .refine((v) => v === "" || /^\/(?!\/)/.test(v) || /^https:\/\//.test(v), "Use an uploaded image.")
  .transform((v) => (v === "" ? null : v))
  .nullable();

// ───────────────────────── Categories ─────────────────────────

export const categoryInputSchema = z.object({
  id: z.string().min(1).max(64).nullable(),
  name: z.string().trim().min(1, "Give the category a name.").max(80),
  slug: slugSchema,
  parentId: z.string().min(1).max(64).nullable(),
  description: optionalText(2000),
  imageUrl: imageUrlSchema,
  seoTitle: optionalText(70),
  seoDescription: optionalText(160),
});
export type CategoryInput = z.input<typeof categoryInputSchema>;
export type ValidCategoryInput = z.output<typeof categoryInputSchema>;

type TreeRow = { id: string; parentId: string | null };

/** `id` and everything under it (cycle-safe). */
export function descendantIds(rows: readonly TreeRow[], id: string): Set<string> {
  const children = new Map<string, string[]>();
  for (const r of rows) {
    if (!r.parentId) continue;
    children.set(r.parentId, [...(children.get(r.parentId) ?? []), r.id]);
  }
  const out = new Set<string>();
  const stack = [id];
  while (stack.length) {
    const next = stack.pop()!;
    if (out.has(next)) continue;
    out.add(next);
    stack.push(...(children.get(next) ?? []));
  }
  return out;
}

/** A category can't sit under itself or one of its own subcategories. */
export function isValidParent(
  rows: readonly TreeRow[],
  id: string | null,
  parentId: string | null,
) {
  if (!parentId) return true;
  if (!rows.some((r) => r.id === parentId)) return false;
  return id === null || !descendantIds(rows, id).has(parentId);
}

/** Automatic collections refer to categories by slug; keep them pointing at a renamed one. */
export function renameCategoryInRules(
  rules: CollectionRules,
  from: string,
  to: string,
): CollectionRules | null {
  let changed = false;
  const conditions = rules.conditions.map((c) => {
    if (c.field === "category" && c.value === from) {
      changed = true;
      return { ...c, value: to };
    }
    return c;
  });
  return changed ? { ...rules, conditions } : null;
}

// ───────────────────────── Collections ─────────────────────────

export const COLLECTION_SORTS = [
  "MANUAL",
  "BEST_SELLING",
  "NEWEST",
  "PRICE_ASC",
  "PRICE_DESC",
  "TITLE_ASC",
] as const;
export type CollectionSortValue = (typeof COLLECTION_SORTS)[number];
export const COLLECTION_SORT_LABEL: Record<CollectionSortValue, string> = {
  MANUAL: "In the order you set",
  BEST_SELLING: "Best selling",
  NEWEST: "Newest first",
  PRICE_ASC: "Price, low to high",
  PRICE_DESC: "Price, high to low",
  TITLE_ASC: "Name, A to Z",
};

export const MAX_COLLECTION_PRODUCTS = 500;

export const collectionInputSchema = z
  .object({
    id: z.string().min(1).max(64).nullable(),
    title: z.string().trim().min(1, "Give the collection a name.").max(120),
    slug: slugSchema,
    description: optionalText(2000),
    imageUrl: imageUrlSchema,
    seoTitle: optionalText(70),
    seoDescription: optionalText(160),
    isPublished: z.boolean(),
    showOnHome: z.boolean(),
    type: z.enum(["MANUAL", "AUTOMATIC"]),
    sortOrder: z.enum(COLLECTION_SORTS),
    /** MANUAL: the products, in order. */
    productIds: z.array(z.string().min(1).max(64)).max(MAX_COLLECTION_PRODUCTS),
    /** AUTOMATIC only. */
    rules: collectionRulesSchema.nullable(),
  })
  .superRefine((c, ctx) => {
    if (c.type === "AUTOMATIC" && !c.rules) {
      ctx.addIssue({ code: "custom", path: ["rules"], message: "Add at least one condition." });
    }
    if (c.type === "AUTOMATIC" && c.sortOrder === "MANUAL") {
      ctx.addIssue({
        code: "custom",
        path: ["sortOrder"],
        message: "Automatic collections can't be ordered by hand. Pick another order.",
      });
    }
    if (new Set(c.productIds).size !== c.productIds.length) {
      ctx.addIssue({ code: "custom", path: ["productIds"], message: "A product is listed twice." });
    }
  })
  .transform((c) => ({
    ...c,
    // Only what the chosen type uses, so a stale value can't come back.
    productIds: c.type === "MANUAL" ? c.productIds : [],
    rules: c.type === "AUTOMATIC" ? c.rules : null,
  }));
export type CollectionInput = z.input<typeof collectionInputSchema>;
export type ValidCollectionInput = z.output<typeof collectionInputSchema>;

/** Move one item in a list (drag and drop, or the arrow buttons). */
export function moveItem<T>(list: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) {
    return [...list];
  }
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
}
