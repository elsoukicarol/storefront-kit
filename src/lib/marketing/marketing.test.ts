import { describe, expect, it } from "vitest";

import { defaultReviewName, reviewInputSchema, reviewReplySchema } from "@/lib/reviews/reviews";

import {
  describeDiscount,
  discountInputSchema,
  discountStatus,
  generateDiscountCode,
  type DiscountInput,
} from "./discounts";

const base: DiscountInput = {
  id: null,
  title: "Summer",
  method: "CODE",
  code: " summer20 ",
  type: "PERCENTAGE",
  value: 2000,
  target: "ALL",
  productIds: [],
  collectionIds: [],
  minSubtotalCents: null,
  usageLimit: null,
  perCustomerLimit: null,
  buyQuantity: null,
  getQuantity: null,
  getDiscountBps: null,
  combinesWithOthers: false,
  startsAt: "2026-06-01T00:00:00.000Z",
  endsAt: null,
  isActive: true,
};

function errors(input: Partial<DiscountInput>) {
  const r = discountInputSchema.safeParse({ ...base, ...input });
  return r.success
    ? {}
    : Object.fromEntries(r.error.issues.map((i) => [i.path.join("."), i.message]));
}

describe("discountInputSchema", () => {
  it("normalizes the code and accepts a percentage discount", () => {
    const r = discountInputSchema.parse(base);
    expect(r.code).toBe("SUMMER20");
    expect(r.value).toBe(2000);
  });

  it("requires a well-formed code for code discounts and drops it for automatic ones", () => {
    expect(errors({ code: "" })).toHaveProperty("code");
    expect(errors({ code: "a b" })).toHaveProperty("code");
    expect(errors({ code: "AB" })).toHaveProperty("code");
    const auto = discountInputSchema.parse({ ...base, method: "AUTOMATIC", code: "IGNORED" });
    expect(auto.code).toBeNull();
  });

  it("checks the value for the type", () => {
    expect(errors({ value: 0 })).toHaveProperty("value");
    expect(errors({ value: 10_001 })).toHaveProperty("value");
    expect(errors({ type: "FIXED_AMOUNT", value: null })).toHaveProperty("value");
    expect(discountInputSchema.parse({ ...base, type: "FREE_SHIPPING" }).value).toBeNull();
  });

  it("needs buy, get and a discount for buy X get Y", () => {
    const e = errors({ type: "BUY_X_GET_Y", value: null });
    expect(Object.keys(e).sort()).toEqual(["buyQuantity", "getDiscountBps", "getQuantity"]);
    const ok = discountInputSchema.parse({
      ...base,
      type: "BUY_X_GET_Y",
      buyQuantity: 2,
      getQuantity: 1,
      getDiscountBps: 10_000,
    });
    expect(ok.value).toBeNull();
    expect(ok.buyQuantity).toBe(2);
  });

  it("requires targets and keeps only the chosen kind", () => {
    expect(errors({ target: "PRODUCTS" })).toHaveProperty("productIds");
    expect(errors({ target: "COLLECTIONS" })).toHaveProperty("collectionIds");
    const r = discountInputSchema.parse({
      ...base,
      target: "PRODUCTS",
      productIds: ["p1", "p1", "p2"],
      collectionIds: ["c1"],
    });
    expect(r.productIds).toEqual(["p1", "p2"]);
    expect(r.collectionIds).toEqual([]);
  });

  it("checks dates and limits", () => {
    expect(errors({ endsAt: "2026-05-01T00:00:00.000Z" })).toHaveProperty("endsAt");
    expect(errors({ usageLimit: 5, perCustomerLimit: 6 })).toHaveProperty("perCustomerLimit");
    expect(errors({ usageLimit: Number.NaN })).toHaveProperty("usageLimit");
    expect(errors({ usageLimit: 0 })).toHaveProperty("usageLimit");
  });
});

describe("discountStatus", () => {
  const now = new Date("2026-07-01T12:00:00Z");
  const d = {
    isActive: true,
    startsAt: new Date("2026-06-01"),
    endsAt: null as Date | null,
    usageLimit: null as number | null,
    usageCount: 0,
  };
  it("covers each state, off and expired first", () => {
    expect(discountStatus(d, now)).toBe("active");
    expect(discountStatus({ ...d, startsAt: new Date("2026-08-01") }, now)).toBe("scheduled");
    expect(discountStatus({ ...d, endsAt: new Date("2026-06-30") }, now)).toBe("expired");
    expect(discountStatus({ ...d, usageLimit: 3, usageCount: 3 }, now)).toBe("used-up");
    expect(discountStatus({ ...d, isActive: false, endsAt: new Date("2026-06-30") }, now)).toBe(
      "off",
    );
  });
});

describe("describeDiscount", () => {
  const money = { currency: "USD", locale: "en-US" };
  const d = {
    type: "PERCENTAGE" as const,
    value: 1500,
    target: "ALL" as const,
    minSubtotalCents: null,
    buyQuantity: null,
    getQuantity: null,
    getDiscountBps: null,
  };
  it("summarizes each type", () => {
    expect(describeDiscount(d, money)).toBe("15% off the order");
    expect(
      describeDiscount({ ...d, type: "FIXED_AMOUNT", value: 1000, minSubtotalCents: 5000 }, money),
    ).toBe("$10.00 off the order · orders over $50.00");
    expect(describeDiscount({ ...d, target: "PRODUCTS", productCount: 1 }, money)).toBe(
      "15% off on 1 product",
    );
    expect(
      describeDiscount(
        { ...d, type: "BUY_X_GET_Y", buyQuantity: 2, getQuantity: 1, getDiscountBps: 10_000 },
        money,
      ),
    ).toBe("Buy 2, get 1 free");
    expect(
      describeDiscount(
        { ...d, type: "BUY_X_GET_Y", buyQuantity: 1, getQuantity: 1, getDiscountBps: 5000 },
        money,
      ),
    ).toBe("Buy 1, get 1 50% off");
  });
});

describe("generateDiscountCode", () => {
  it("builds a valid, unambiguous code", () => {
    let n = 0;
    const code = generateDiscountCode("spring sale", () => n++ % 31);
    expect(code).toBe("SPRINGSALE-ABCDEF");
    expect(generateDiscountCode()).toMatch(/^[A-HJKMNP-Z2-9]{6}$/);
  });
});

describe("reviews", () => {
  const review = {
    productId: "p1",
    rating: 5,
    title: "",
    body: "Lovely shirt, fits well.",
    authorName: "Jane D.",
  };
  it("cleans up text and turns an empty title into null", () => {
    const r = reviewInputSchema.parse({ ...review, body: "  Great\r\n\n\n\nquality!!  " });
    expect(r.body).toBe("Great\n\nquality!!");
    expect(r.title).toBeNull();
  });
  it("rejects missing ratings and very short reviews", () => {
    expect(reviewInputSchema.safeParse({ ...review, rating: 0 }).success).toBe(false);
    expect(reviewInputSchema.safeParse({ ...review, body: "ok" }).success).toBe(false);
    expect(reviewInputSchema.safeParse({ ...review, authorName: "  " }).success).toBe(false);
  });
  it("treats an empty reply as removing it", () => {
    expect(reviewReplySchema.parse({ id: "r1", reply: "  " }).reply).toBeNull();
  });
  it("shortens a full name for display", () => {
    expect(defaultReviewName("Jane van Doe")).toBe("Jane D.");
    expect(defaultReviewName("Prince")).toBe("Prince");
    expect(defaultReviewName(null)).toBe("");
  });
});
