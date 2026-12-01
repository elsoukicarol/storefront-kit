import { z } from "zod";

/**
 * Rules for AUTOMATIC collections, stored as JSON in Collection.rules.
 * The server compiles them to a DB query (src/server/catalog/where.ts);
 * `matchesRules` is the reference implementation, used by tests and the admin preview.
 */
export const ruleConditionSchema = z.discriminatedUnion("field", [
  z.object({
    field: z.literal("tag"),
    op: z.enum(["equals", "not_equals"]),
    value: z.string().min(1),
  }),
  z.object({ field: z.literal("price"), op: z.enum(["gt", "lt"]), value: z.number().int().min(0) }),
  z.object({
    field: z.literal("category"),
    op: z.enum(["equals", "not_equals"]),
    value: z.string().min(1),
  }),
]);

export const collectionRulesSchema = z.object({
  match: z.enum(["all", "any"]),
  conditions: z.array(ruleConditionSchema).min(1).max(20),
});

export type RuleCondition = z.infer<typeof ruleConditionSchema>;
export type CollectionRules = z.infer<typeof collectionRulesSchema>;

export type RuleSubject = {
  tags: readonly string[];
  /** Lowest variant price, base currency cents. */
  priceMinCents: number;
  /** Slug of the product's category and all its ancestors. */
  categorySlugs: readonly string[];
};

export function matchesCondition(product: RuleSubject, condition: RuleCondition): boolean {
  switch (condition.field) {
    case "tag": {
      const has = product.tags.some((t) => t.toLowerCase() === condition.value.toLowerCase());
      return condition.op === "equals" ? has : !has;
    }
    case "price":
      return condition.op === "gt"
        ? product.priceMinCents > condition.value
        : product.priceMinCents < condition.value;
    case "category": {
      const inCategory = product.categorySlugs.includes(condition.value);
      return condition.op === "equals" ? inCategory : !inCategory;
    }
  }
}

export function matchesRules(product: RuleSubject, rules: CollectionRules): boolean {
  const results = rules.conditions.map((c) => matchesCondition(product, c));
  return rules.match === "all" ? results.every(Boolean) : results.some(Boolean);
}

/** Parse stored JSON; invalid rules make the collection empty rather than crash. */
export function parseCollectionRules(value: unknown): CollectionRules | null {
  const parsed = collectionRulesSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
