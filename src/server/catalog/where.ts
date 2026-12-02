import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import type { CollectionRules, RuleCondition } from "@/lib/catalog/collection-rules";

import type { CategoryNode } from "./types";

/** Products shoppers may see: active and (if scheduled) already published. */
export function visibleProductWhere(now: Date): Prisma.ProductWhereInput {
  return {
    status: "ACTIVE",
    OR: [{ publishAt: null }, { publishAt: { lte: now } }],
    variants: { some: {} },
  };
}

/** A category and all of its descendants. */
export function descendantIds(node: CategoryNode): string[] {
  return [node.id, ...node.children.flatMap(descendantIds)];
}

function conditionWhere(
  condition: RuleCondition,
  categoriesBySlug: Map<string, CategoryNode>,
): Prisma.ProductWhereInput {
  switch (condition.field) {
    case "tag": {
      // Tags are stored as entered; match case-insensitively on common casings.
      const variants = [...new Set([condition.value, condition.value.toLowerCase()])];
      const has: Prisma.ProductWhereInput = { tags: { hasSome: variants } };
      return condition.op === "equals" ? has : { NOT: has };
    }
    case "price":
      return {
        priceMinCents: condition.op === "gt" ? { gt: condition.value } : { lt: condition.value },
      };
    case "category": {
      const node = categoriesBySlug.get(condition.value);
      const inCategory: Prisma.ProductWhereInput = {
        categoryId: { in: node ? descendantIds(node) : [] },
      };
      return condition.op === "equals" ? inCategory : { NOT: inCategory };
    }
  }
}

/** Compile automatic-collection rules (see src/lib/catalog/collection-rules.ts) to a Prisma filter. */
export function rulesWhere(
  rules: CollectionRules,
  categoriesBySlug: Map<string, CategoryNode>,
): Prisma.ProductWhereInput {
  const parts = rules.conditions.map((c) => conditionWhere(c, categoriesBySlug));
  return rules.match === "all" ? { AND: parts } : { OR: parts };
}

/**
 * Attribute filters (option values). All selected options must be satisfied by
 * the SAME variant, e.g. Color=Red AND Size=M means a red M exists, not just
 * "some red variant and some M variant".
 */
export function attributesWhere(attributes: Record<string, string[]>): Prisma.ProductWhereInput {
  const entries = Object.entries(attributes).filter(([, values]) => values.length > 0);
  if (entries.length === 0) return {};
  return {
    variants: {
      some: {
        AND: entries.map(([name, values]) => ({
          optionValues: {
            some: {
              optionValue: {
                option: { name: { equals: name, mode: "insensitive" } },
                OR: values.map((value) => ({ value: { equals: value, mode: "insensitive" } })),
              },
            },
          },
        })),
      },
    },
  };
}

export function priceWhere(min?: number, max?: number): Prisma.ProductWhereInput {
  if (min === undefined && max === undefined) return {};
  return {
    priceMinCents: {
      ...(min !== undefined ? { gte: min } : {}),
      ...(max !== undefined ? { lte: max } : {}),
    },
  };
}

/** Turn free text into a safe prefix tsquery: "blue mu" → "blue:* & mu:*". */
export function toPrefixTsQuery(text: string): string | null {
  const terms = text
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((t) => t.length > 0)
    .slice(0, 8);
  return terms.length > 0 ? terms.map((t) => `${t}:*`).join(" & ") : null;
}
