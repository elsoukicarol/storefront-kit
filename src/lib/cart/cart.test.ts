import { describe, expect, it } from "vitest";

import {
  applyCartOp,
  cartTotals,
  MAX_CART_LINES,
  MAX_LINE_QUANTITY,
  maxQuantityFor,
  mergeCarts,
  normalizeLines,
  reconcileLine,
} from "./cart";
import { parseGuestLines } from "./schemas";

describe("normalizeLines", () => {
  it("merges duplicates, drops empty lines and clamps quantities", () => {
    expect(
      normalizeLines([
        { variantId: "a", quantity: 2 },
        { variantId: "b", quantity: 0 },
        { variantId: "a", quantity: 3 },
        { variantId: "c", quantity: 500 },
      ]),
    ).toEqual([
      { variantId: "a", quantity: 5 },
      { variantId: "c", quantity: MAX_LINE_QUANTITY },
    ]);
  });

  it("caps the number of lines", () => {
    const many = Array.from({ length: MAX_CART_LINES + 5 }, (_, i) => ({
      variantId: `v${i}`,
      quantity: 1,
    }));
    expect(normalizeLines(many)).toHaveLength(MAX_CART_LINES);
  });
});

describe("parseGuestLines", () => {
  it("keeps valid entries and drops junk", () => {
    expect(
      parseGuestLines([
        { variantId: "a", quantity: 1 },
        { variantId: "", quantity: 1 },
        { variantId: "b", quantity: -2 },
        { variantId: "c", quantity: 1.5 },
        "nope",
        null,
        { variantId: "a", quantity: 2, priceCents: 1 },
      ]),
    ).toEqual([{ variantId: "a", quantity: 3 }]);
  });

  it("returns an empty cart for anything that isn't an array", () => {
    expect(parseGuestLines({ variantId: "a" })).toEqual([]);
    expect(parseGuestLines(undefined)).toEqual([]);
  });
});

describe("applyCartOp", () => {
  const lines = [
    { variantId: "a", quantity: 1 },
    { variantId: "b", quantity: 2 },
  ];

  it("adds to an existing line or appends a new one", () => {
    expect(applyCartOp(lines, { type: "add", variantId: "a", quantity: 2 })).toEqual([
      { variantId: "a", quantity: 3 },
      { variantId: "b", quantity: 2 },
    ]);
    expect(applyCartOp(lines, { type: "add", variantId: "c", quantity: 1 })).toHaveLength(3);
  });

  it("sets, and removes when set to zero", () => {
    expect(applyCartOp(lines, { type: "set", variantId: "b", quantity: 5 })[1]).toEqual({
      variantId: "b",
      quantity: 5,
    });
    expect(applyCartOp(lines, { type: "set", variantId: "b", quantity: 0 })).toEqual([lines[0]]);
  });

  it("removes and clears", () => {
    expect(applyCartOp(lines, { type: "remove", variantId: "a" })).toEqual([lines[1]]);
    expect(applyCartOp(lines, { type: "clear" })).toEqual([]);
  });

  it("does not add a new line to a full cart", () => {
    const full = Array.from({ length: MAX_CART_LINES }, (_, i) => ({
      variantId: `v${i}`,
      quantity: 1,
    }));
    expect(applyCartOp(full, { type: "add", variantId: "new", quantity: 1 })).toEqual(full);
    expect(applyCartOp(full, { type: "add", variantId: "v0", quantity: 1 })[0]!.quantity).toBe(2);
  });

  it("does not mutate its input", () => {
    const copy = structuredClone(lines);
    applyCartOp(lines, { type: "add", variantId: "a", quantity: 1 });
    expect(lines).toEqual(copy);
  });
});

describe("mergeCarts", () => {
  it("adds guest quantities to the saved cart and keeps saved order first", () => {
    expect(
      mergeCarts(
        [
          { variantId: "a", quantity: 1 },
          { variantId: "b", quantity: 1 },
        ],
        [
          { variantId: "c", quantity: 2 },
          { variantId: "a", quantity: 2 },
        ],
      ),
    ).toEqual([
      { variantId: "a", quantity: 3 },
      { variantId: "b", quantity: 1 },
      { variantId: "c", quantity: 2 },
    ]);
  });

  it("clamps merged quantities", () => {
    expect(
      mergeCarts([{ variantId: "a", quantity: 90 }], [{ variantId: "a", quantity: 90 }]),
    ).toEqual([{ variantId: "a", quantity: MAX_LINE_QUANTITY }]);
  });
});

describe("availability", () => {
  const inStock = { purchasable: true, stock: 3, allowBackorder: false };

  it("limits quantity to stock unless backorders are allowed", () => {
    expect(maxQuantityFor(inStock)).toBe(3);
    expect(maxQuantityFor({ ...inStock, stock: 0, allowBackorder: true })).toBe(MAX_LINE_QUANTITY);
    expect(maxQuantityFor({ ...inStock, purchasable: false })).toBe(0);
  });

  it("flags lines that can't be bought and lowers ones above stock", () => {
    const line = { variantId: "a", quantity: 5 };
    expect(reconcileLine(line, undefined).issue).toBe("unavailable");
    expect(reconcileLine(line, { ...inStock, purchasable: false }).issue).toBe("unavailable");
    expect(reconcileLine(line, { ...inStock, stock: 0 })).toEqual({
      quantity: 5,
      maxQuantity: 0,
      issue: "soldOut",
    });
    expect(reconcileLine(line, inStock)).toEqual({ quantity: 3, maxQuantity: 3, issue: "reduced" });
    expect(reconcileLine({ variantId: "a", quantity: 2 }, inStock).issue).toBeNull();
  });

  it("only totals lines that can be bought", () => {
    expect(
      cartTotals([
        { quantity: 2, unitPriceCents: 1000, issue: null },
        { quantity: 1, unitPriceCents: 500, issue: "reduced" },
        { quantity: 4, unitPriceCents: 999, issue: "soldOut" },
        { quantity: 1, unitPriceCents: 999, issue: "unavailable" },
      ]),
    ).toEqual({ itemCount: 3, subtotalCents: 2500 });
  });
});
