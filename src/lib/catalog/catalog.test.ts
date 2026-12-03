import { describe, expect, it } from "vitest";

import { matchesRules, parseCollectionRules, type RuleSubject } from "./collection-rules";
import {
  effectiveSort,
  hasActiveFilters,
  listingSeo,
  parseListingParams,
  serializeListingParams,
  toggleAttribute,
  withParams,
} from "./listing-params";
import { pageCount, paginationLinks } from "./pagination";
import {
  findVariant,
  initialSelection,
  isValueAvailable,
  selectValue,
  type VariantLike,
} from "./variants";

describe("listing params", () => {
  it("parses a full query", () => {
    expect(
      parseListingParams({
        q: " mug ",
        sort: "price-asc",
        page: "2",
        min: "10",
        max: "50",
        "f.Color": "Red,blue",
      }),
    ).toEqual({
      q: "mug",
      sort: "price-asc",
      page: 2,
      min: 10,
      max: 50,
      attributes: { color: ["red", "blue"] },
    });
  });

  it("drops invalid values instead of throwing", () => {
    expect(
      parseListingParams({
        sort: "nope",
        page: "-3",
        min: "abc",
        max: "",
        "f.": "x",
        "f.size": "",
      }),
    ).toEqual({
      q: undefined,
      sort: undefined,
      page: 1,
      min: undefined,
      max: undefined,
      attributes: {},
    });
  });

  it("swaps min/max when reversed and caps the query length", () => {
    const p = parseListingParams({ min: "80", max: "20", q: "x".repeat(500) });
    expect([p.min, p.max]).toEqual([20, 80]);
    expect(p.q).toHaveLength(100);
  });

  it("round-trips through the URL with stable ordering", () => {
    const qs = "?q=tote&sort=newest&min=5&f.color=red%2Cgreen&f.size=m&page=3";
    const parsed = parseListingParams(Object.fromEntries(new URLSearchParams(qs)));
    expect(serializeListingParams(parsed)).toBe(qs);
  });

  it("toggles attributes and resets to page 1", () => {
    const p = parseListingParams({ page: "4", "f.color": "red" });
    const added = toggleAttribute(p, "Color", "Blue");
    expect(added.attributes).toEqual({ color: ["red", "blue"] });
    expect(added.page).toBe(1);
    expect(toggleAttribute(toggleAttribute(p, "color", "red"), "x", "y").attributes).toEqual({
      x: ["y"],
    });
    expect(withParams(p, { page: 5 }).page).toBe(5);
    expect(withParams(p, { sort: "newest" }).page).toBe(1);
  });

  it("chooses a sensible default sort", () => {
    expect(effectiveSort(parseListingParams({}))).toBe("featured");
    expect(effectiveSort(parseListingParams({ q: "mug" }))).toBe("relevance");
    expect(effectiveSort(parseListingParams({ sort: "relevance" }))).toBe("featured");
  });

  it("detects active filters", () => {
    expect(hasActiveFilters(parseListingParams({ sort: "newest" }))).toBe(false);
    expect(hasActiveFilters(parseListingParams({ min: "0" }))).toBe(true);
  });
});

describe("pagination", () => {
  it("counts pages", () => {
    expect(pageCount(0, 12)).toBe(1);
    expect(pageCount(25, 12)).toBe(3);
  });

  it("builds compact page links", () => {
    const describe = (current: number, total: number) =>
      paginationLinks(current, total)
        .map((l) => (l.type === "gap" ? "…" : l.current ? `[${l.page}]` : String(l.page)))
        .join(" ");
    expect(describe(1, 1)).toBe("[1]");
    expect(describe(5, 12)).toBe("1 … 4 [5] 6 … 12");
    expect(describe(1, 12)).toBe("[1] 2 … 12");
    expect(describe(3, 12)).toBe("1 2 [3] 4 … 12"); // no gap for a single missing page
  });
});

describe("collection rules", () => {
  const product: RuleSubject = {
    tags: ["Summer", "cotton"],
    priceMinCents: 2500,
    categorySlugs: ["apparel", "tops"],
  };

  it("matches all / any", () => {
    const rules = parseCollectionRules({
      match: "all",
      conditions: [
        { field: "tag", op: "equals", value: "summer" },
        { field: "price", op: "lt", value: 3000 },
        { field: "category", op: "equals", value: "apparel" },
      ],
    })!;
    expect(matchesRules(product, rules)).toBe(true);
    expect(matchesRules({ ...product, priceMinCents: 5000 }, rules)).toBe(false);
    expect(matchesRules({ ...product, priceMinCents: 5000 }, { ...rules, match: "any" })).toBe(
      true,
    );
  });

  it("supports negative conditions", () => {
    const rules = parseCollectionRules({
      match: "all",
      conditions: [{ field: "tag", op: "not_equals", value: "sale" }],
    })!;
    expect(matchesRules(product, rules)).toBe(true);
  });

  it("rejects malformed rules", () => {
    expect(parseCollectionRules({ match: "all", conditions: [] })).toBeNull();
    expect(
      parseCollectionRules({
        match: "all",
        conditions: [{ field: "price", op: "gt", value: "10" }],
      }),
    ).toBeNull();
    expect(parseCollectionRules(null)).toBeNull();
  });
});

describe("variant selection", () => {
  const variants: VariantLike[] = [
    { id: "s-red", stock: 0, options: { Size: "S", Color: "Red" } },
    { id: "m-red", stock: 3, options: { Size: "M", Color: "Red" } },
    { id: "s-blue", stock: 5, options: { Size: "S", Color: "Blue" } },
  ];

  it("finds the variant for a full selection", () => {
    expect(findVariant(variants, { Size: "M", Color: "Red" })?.id).toBe("m-red");
    expect(findVariant(variants, { Size: "M", Color: "Blue" })).toBeUndefined();
  });

  it("starts on the first available variant", () => {
    expect(initialSelection(variants, false)).toEqual({ Size: "M", Color: "Red" });
    expect(initialSelection(variants, true)).toEqual({ Size: "S", Color: "Red" });
    expect(initialSelection([], false)).toEqual({});
  });

  it("marks values that can't be bought with the current selection", () => {
    const sel = { Size: "S", Color: "Red" };
    expect(isValueAvailable(variants, sel, "Color", "Blue", false)).toBe(true);
    expect(isValueAvailable(variants, sel, "Color", "Red", false)).toBe(false); // S/Red sold out
    expect(isValueAvailable(variants, sel, "Color", "Red", true)).toBe(true); // backorders allowed
  });

  it("jumps to the closest existing variant for impossible combinations", () => {
    expect(selectValue(variants, { Size: "M", Color: "Red" }, "Color", "Blue", false)).toEqual({
      Size: "S",
      Color: "Blue",
    });
    expect(selectValue(variants, { Size: "S", Color: "Red" }, "Size", "M", false)).toEqual({
      Size: "M",
      Color: "Red",
    });
  });
});

describe("listingSeo", () => {
  it("indexes each page of the plain listing under its own URL", () => {
    expect(listingSeo("/collections/all", {})).toEqual({
      canonical: "/collections/all",
      index: true,
    });
    expect(listingSeo("/collections/all", { page: "3" })).toEqual({
      canonical: "/collections/all?page=3",
      index: true,
    });
  });

  it("keeps filtered and re-sorted views out of the index", () => {
    for (const raw of [{ sort: "price-asc" }, { min: "10" }, { "f.color": "red" }, { q: "mug" }]) {
      expect(listingSeo("/collections/all", raw)).toEqual({
        canonical: "/collections/all",
        index: false,
      });
    }
  });

  it("ignores junk page numbers", () => {
    expect(listingSeo("/c", { page: "-1" }).canonical).toBe("/c");
  });
});
