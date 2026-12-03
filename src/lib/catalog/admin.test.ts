import { describe, expect, it } from "vitest";

import {
  categoryInputSchema,
  collectionInputSchema,
  descendantIds,
  isValidParent,
  moveItem,
  renameCategoryInRules,
  type CollectionInput,
} from "./admin";

const tree = [
  { id: "home", parentId: null },
  { id: "kitchen", parentId: "home" },
  { id: "mugs", parentId: "kitchen" },
  { id: "garden", parentId: "home" },
  { id: "apparel", parentId: null },
];

describe("descendantIds", () => {
  it("includes the category and everything under it", () => {
    expect([...descendantIds(tree, "home")].sort()).toEqual(["garden", "home", "kitchen", "mugs"]);
    expect([...descendantIds(tree, "mugs")]).toEqual(["mugs"]);
  });

  it("survives a cycle in bad data", () => {
    const cyclic = [
      { id: "a", parentId: "b" },
      { id: "b", parentId: "a" },
    ];
    expect([...descendantIds(cyclic, "a")].sort()).toEqual(["a", "b"]);
  });
});

describe("isValidParent", () => {
  it("allows the top level and unrelated parents", () => {
    expect(isValidParent(tree, "kitchen", null)).toBe(true);
    expect(isValidParent(tree, "kitchen", "apparel")).toBe(true);
    expect(isValidParent(tree, null, "mugs")).toBe(true);
  });

  it("rejects itself, its descendants and missing parents", () => {
    expect(isValidParent(tree, "kitchen", "kitchen")).toBe(false);
    expect(isValidParent(tree, "home", "mugs")).toBe(false);
    expect(isValidParent(tree, "kitchen", "nope")).toBe(false);
  });
});

describe("renameCategoryInRules", () => {
  const rules = {
    match: "all" as const,
    conditions: [
      { field: "category" as const, op: "equals" as const, value: "kitchen" },
      { field: "tag" as const, op: "equals" as const, value: "kitchen" },
      { field: "price" as const, op: "lt" as const, value: 2000 },
    ],
  };

  it("renames only category conditions", () => {
    expect(renameCategoryInRules(rules, "kitchen", "cookware")?.conditions).toEqual([
      { field: "category", op: "equals", value: "cookware" },
      { field: "tag", op: "equals", value: "kitchen" },
      { field: "price", op: "lt", value: 2000 },
    ]);
  });

  it("returns null when nothing refers to it", () => {
    expect(renameCategoryInRules(rules, "garden", "yard")).toBeNull();
  });
});

describe("categoryInputSchema", () => {
  it("turns blank optional fields into null", () => {
    const r = categoryInputSchema.parse({
      id: null,
      name: " Mugs ",
      slug: "mugs",
      parentId: null,
      description: "",
      imageUrl: "",
      seoTitle: "",
      seoDescription: "",
    });
    expect(r).toMatchObject({ name: "Mugs", description: null, imageUrl: null, seoTitle: null });
  });

  it("rejects bad handles and outside image URLs", () => {
    const r = categoryInputSchema.safeParse({
      id: null,
      name: "Mugs",
      slug: "Mugs!",
      parentId: null,
      description: "",
      imageUrl: "http://example.com/a.png",
      seoTitle: "",
      seoDescription: "",
    });
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.path[0]).sort()).toEqual(["imageUrl", "slug"]);
  });
});

describe("collectionInputSchema", () => {
  const base: CollectionInput = {
    id: null,
    title: "Summer",
    slug: "summer",
    description: "",
    imageUrl: "",
    seoTitle: "",
    seoDescription: "",
    isPublished: true,
    showOnHome: false,
    type: "MANUAL",
    sortOrder: "MANUAL",
    productIds: ["p1", "p2"],
    rules: { match: "all", conditions: [{ field: "tag", op: "equals", value: "summer" }] },
  };

  it("keeps products and drops rules for manual collections", () => {
    const r = collectionInputSchema.parse(base);
    expect(r.productIds).toEqual(["p1", "p2"]);
    expect(r.rules).toBeNull();
  });

  it("keeps rules and drops products for automatic collections", () => {
    const r = collectionInputSchema.parse({ ...base, type: "AUTOMATIC", sortOrder: "NEWEST" });
    expect(r.productIds).toEqual([]);
    expect(r.rules?.conditions).toHaveLength(1);
  });

  it("requires rules and a non-manual order for automatic collections", () => {
    const r = collectionInputSchema.safeParse({ ...base, type: "AUTOMATIC", rules: null });
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.path[0]).sort()).toEqual(["rules", "sortOrder"]);
  });

  it("rejects a product listed twice", () => {
    const r = collectionInputSchema.safeParse({ ...base, productIds: ["p1", "p1"] });
    expect(r.error?.issues[0]?.path).toEqual(["productIds"]);
  });
});

describe("moveItem", () => {
  it("moves down and up", () => {
    expect(moveItem(["a", "b", "c", "d"], 0, 2)).toEqual(["b", "c", "a", "d"]);
    expect(moveItem(["a", "b", "c", "d"], 3, 1)).toEqual(["a", "d", "b", "c"]);
  });

  it("returns a copy unchanged for out-of-range moves", () => {
    const list = ["a", "b"];
    const r = moveItem(list, 0, 5);
    expect(r).toEqual(list);
    expect(r).not.toBe(list);
  });
});
