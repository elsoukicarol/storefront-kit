import { describe, expect, it } from "vitest";

import {
  ancestorsOf,
  buildCategoryTree,
  findByPath,
  flattenTree,
  type CategoryRow,
} from "./categories";

const row = (id: string, parentId: string | null, position = 0): CategoryRow => ({
  id,
  name: id,
  slug: id,
  parentId,
  position,
});

describe("category tree", () => {
  const rows = [
    row("kitchen", "home", 1),
    row("home", null, 0),
    row("decor", "home", 0),
    row("apparel", null, 1),
  ];
  const tree = buildCategoryTree(rows);

  it("nests children and orders by position", () => {
    expect(tree.map((n) => n.slug)).toEqual(["home", "apparel"]);
    expect(tree[0]!.children.map((n) => n.slug)).toEqual(["decor", "kitchen"]);
  });

  it("assigns URL paths", () => {
    expect(flattenTree(tree).map((n) => n.path.join("/"))).toEqual([
      "home",
      "home/decor",
      "home/kitchen",
      "apparel",
    ]);
  });

  it("finds nodes by full path only", () => {
    expect(findByPath(tree, ["home", "kitchen"])?.id).toBe("kitchen");
    expect(findByPath(tree, ["kitchen"])).toBeUndefined();
    expect(findByPath(tree, ["home", "nope"])).toBeUndefined();
  });

  it("lists ancestors for breadcrumbs", () => {
    expect(ancestorsOf(tree, "kitchen").map((n) => n.id)).toEqual(["home", "kitchen"]);
    expect(ancestorsOf(tree, "missing")).toEqual([]);
  });

  it("survives orphans and cycles", () => {
    const bad = buildCategoryTree([row("a", "b"), row("b", "a"), row("c", "ghost")]);
    expect(bad.map((n) => n.id).sort()).toEqual(["a", "b", "c"]);
  });
});
