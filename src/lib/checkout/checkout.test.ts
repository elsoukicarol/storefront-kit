import { describe, expect, it } from "vitest";

import type { CurrencyContext } from "@/lib/money/money";

import { allocate } from "./allocate";
import {
  evaluateDiscount,
  normalizeCode,
  selectDiscounts,
  unavailableReason,
  type DiscountData,
  type DiscountLine,
} from "./discounts";
import { computeQuote, type QuoteInput, type QuoteLine } from "./quote";
import {
  defaultShippingOption,
  matchZone,
  shippingOptions,
  type ShippingZoneData,
} from "./shipping";
import { findTaxRate, taxOn, type TaxRateData } from "./tax";

const usd: CurrencyContext = {
  code: "USD",
  locale: "en-US",
  rate: 1,
  rounding: "none",
  baseCode: "USD",
};
const eur: CurrencyContext = {
  code: "EUR",
  locale: "de-DE",
  rate: 0.92,
  rounding: "x.99",
  baseCode: "USD",
};

function discount(overrides: Partial<DiscountData>): DiscountData {
  return {
    id: "d1",
    title: "Discount",
    method: "CODE",
    code: "CODE",
    type: "PERCENTAGE",
    value: 1000,
    target: "ALL",
    productIds: [],
    collectionIds: [],
    minSubtotalCents: null,
    usageLimit: null,
    usageCount: 0,
    perCustomerLimit: null,
    buyQuantity: null,
    getQuantity: null,
    getDiscountBps: null,
    combinesWithOthers: false,
    startsAt: new Date("2026-01-01"),
    endsAt: null,
    isActive: true,
    ...overrides,
  };
}

const ZONES: ShippingZoneData[] = [
  {
    id: "us",
    name: "US",
    areas: ["US"],
    position: 0,
    rates: [
      {
        id: "std",
        name: "Standard",
        type: "FLAT",
        priceCents: 695,
        minValue: null,
        maxValue: null,
        freeAboveCents: 7500,
        position: 0,
      },
      {
        id: "exp",
        name: "Express",
        type: "FLAT",
        priceCents: 1595,
        minValue: null,
        maxValue: null,
        freeAboveCents: null,
        position: 1,
      },
    ],
  },
  {
    id: "hawaii",
    name: "Hawaii",
    areas: ["US-HI"],
    position: 1,
    rates: [
      {
        id: "hi",
        name: "Island",
        type: "FLAT",
        priceCents: 2500,
        minValue: null,
        maxValue: null,
        freeAboveCents: null,
        position: 0,
      },
    ],
  },
  {
    id: "eu",
    name: "Europe",
    areas: ["DE", "FR"],
    position: 2,
    rates: [
      {
        id: "light",
        name: "Up to 1 kg",
        type: "WEIGHT_BASED",
        priceCents: 1295,
        minValue: 0,
        maxValue: 1000,
        freeAboveCents: null,
        position: 0,
      },
      {
        id: "heavy",
        name: "1–5 kg",
        type: "WEIGHT_BASED",
        priceCents: 2495,
        minValue: 1001,
        maxValue: 5000,
        freeAboveCents: null,
        position: 1,
      },
    ],
  },
];

const TAX: TaxRateData[] = [
  { name: "CA sales tax", country: "US", region: "US-CA", rateBps: 725, appliesToShipping: true },
  { name: "UK VAT", country: "GB", region: null, rateBps: 2000, appliesToShipping: true },
  { name: "DE VAT", country: "DE", region: null, rateBps: 1900, appliesToShipping: false },
];

describe("allocate", () => {
  it("splits proportionally and always adds up exactly", () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(10, [3000, 1000])).toEqual([8, 2]);
    const parts = allocate(999, [123, 456, 789, 1]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(999);
  });

  it("gives nothing to zero weights and handles nothing to split", () => {
    expect(allocate(50, [0, 10, 0])).toEqual([0, 50, 0]);
    expect(allocate(0, [1, 2])).toEqual([0, 0]);
    expect(allocate(5, [0, 0])).toEqual([0, 0]);
  });
});

describe("shipping", () => {
  it("prefers a zone listing the exact region over the whole country", () => {
    expect(matchZone(ZONES, "US", "US-HI")?.id).toBe("hawaii");
    expect(matchZone(ZONES, "US", "US-CA")?.id).toBe("us");
    expect(matchZone(ZONES, "JP", null)).toBeNull();
  });

  it("applies free-shipping thresholds and keeps the admin's order", () => {
    const below = shippingOptions(ZONES[0]!, { weightGrams: 0, subtotalBaseCents: 7499 }, usd);
    expect(below.map((o) => [o.id, o.priceCents])).toEqual([
      ["std", 695],
      ["exp", 1595],
    ]);
    const above = shippingOptions(ZONES[0]!, { weightGrams: 0, subtotalBaseCents: 7500 }, usd);
    expect(above[0]).toMatchObject({ id: "std", priceCents: 0, freeByThreshold: true });
  });

  it("preselects a delivery option, never local pickup", () => {
    const options = [
      {
        id: "pickup",
        name: "Pickup",
        type: "LOCAL_PICKUP" as const,
        priceCents: 0,
        freeByThreshold: false,
      },
      {
        id: "std",
        name: "Standard",
        type: "FLAT" as const,
        priceCents: 695,
        freeByThreshold: false,
      },
    ];
    expect(defaultShippingOption(options, null)?.id).toBe("std");
    expect(defaultShippingOption(options, "pickup")?.id).toBe("pickup");
    expect(defaultShippingOption(options, "gone")?.id).toBe("std");
    expect(defaultShippingOption([options[0]!], null)?.id).toBe("pickup");
    expect(defaultShippingOption([], null)).toBeNull();
  });

  it("picks weight brackets and converts without the price rounding rule", () => {
    const light = shippingOptions(ZONES[2]!, { weightGrams: 800, subtotalBaseCents: 0 }, eur);
    expect(light).toHaveLength(1);
    expect(light[0]).toMatchObject({ id: "light", priceCents: 1191 }); // 12.95 × 0.92, not x.99
    const heavy = shippingOptions(ZONES[2]!, { weightGrams: 1200, subtotalBaseCents: 0 }, eur);
    expect(heavy.map((o) => o.id)).toEqual(["heavy"]);
    expect(shippingOptions(ZONES[2]!, { weightGrams: 9000, subtotalBaseCents: 0 }, eur)).toEqual(
      [],
    );
  });
});

describe("tax", () => {
  it("uses the region rate before the country rate", () => {
    expect(findTaxRate(TAX, "US", "US-CA")?.rateBps).toBe(725);
    expect(findTaxRate(TAX, "US", "US-NY")).toBeNull();
    expect(findTaxRate(TAX, "GB", null)?.rateBps).toBe(2000);
  });

  it("adds tax on top, or extracts it from tax-inclusive prices", () => {
    expect(taxOn(10_000, 725, false)).toBe(725);
    expect(taxOn(12_000, 2000, true)).toBe(2000);
    expect(taxOn(0, 2000, true)).toBe(0);
  });
});

describe("discount availability", () => {
  const now = new Date("2026-06-01");
  it("checks dates, usage limits and per-customer limits", () => {
    expect(unavailableReason(discount({}), { now, customerUses: 0 })).toBeNull();
    expect(
      unavailableReason(discount({ endsAt: new Date("2026-05-01") }), { now, customerUses: 0 }),
    ).toMatch(/expired/);
    expect(
      unavailableReason(discount({ startsAt: new Date("2026-07-01") }), { now, customerUses: 0 }),
    ).toMatch(/isn't active/);
    expect(
      unavailableReason(discount({ usageLimit: 5, usageCount: 5 }), { now, customerUses: 0 }),
    ).toMatch(/usage limit/);
    expect(unavailableReason(discount({ perCustomerLimit: 1 }), { now, customerUses: 1 })).toMatch(
      /already used/,
    );
  });

  it("normalizes typed codes", () => {
    expect(normalizeCode("  welcome10 ")).toBe("WELCOME10");
  });
});

describe("evaluateDiscount", () => {
  const lines: DiscountLine[] = [
    { productId: "shirt", collectionIds: ["summer"], quantity: 2, amountCents: 4000 },
    { productId: "socks", collectionIds: [], quantity: 3, amountCents: 1500 },
  ];
  const gross = lines.map((l) => l.amountCents);

  it("takes a percentage off only the targeted products", () => {
    const result = evaluateDiscount(
      discount({ target: "PRODUCTS", productIds: ["shirt"], value: 2500 }),
      lines,
      gross,
      usd,
      5500,
    );
    expect(result).toMatchObject({ ok: true, applied: { amountCents: 1000, perLine: [1000, 0] } });
  });

  it("targets collections", () => {
    const result = evaluateDiscount(
      discount({ target: "COLLECTIONS", collectionIds: ["summer"], value: 1000 }),
      lines,
      gross,
      usd,
      5500,
    );
    expect(result).toMatchObject({ ok: true, applied: { perLine: [400, 0] } });
  });

  it("caps a fixed amount at what the items cost and converts currency without rounding up", () => {
    const capped = evaluateDiscount(
      discount({ type: "FIXED_AMOUNT", value: 100_000 }),
      lines,
      gross,
      usd,
      5500,
    );
    expect(capped).toMatchObject({ ok: true, applied: { amountCents: 5500 } });
    const inEur = evaluateDiscount(
      discount({ type: "FIXED_AMOUNT", value: 1500 }),
      lines,
      gross,
      eur,
      5500,
    );
    expect(inEur).toMatchObject({ ok: true, applied: { amountCents: 1380 } });
  });

  it("explains a minimum subtotal in the shopper's currency", () => {
    const result = evaluateDiscount(
      discount({ minSubtotalCents: 10_000 }),
      lines,
      gross,
      usd,
      5500,
    );
    expect(result).toEqual({ ok: false, reason: "Spend $100.00 or more to use this code." });
  });

  it("buy 2 get 1 free discounts the cheapest unit per set", () => {
    const bxgy = discount({
      type: "BUY_X_GET_Y",
      target: "ALL",
      buyQuantity: 2,
      getQuantity: 1,
      getDiscountBps: 10_000,
    });
    // 2 shirts at 20.00 + 3 socks at 5.00 = 5 units → 1 set → one sock free.
    expect(evaluateDiscount(bxgy, lines, gross, usd, 5500)).toMatchObject({
      ok: true,
      applied: { amountCents: 500, perLine: [0, 500] },
    });
    const tooFew = evaluateDiscount(
      bxgy,
      [{ productId: "socks", collectionIds: [], quantity: 2, amountCents: 1000 }],
      [1000],
      usd,
      1000,
    );
    expect(tooFew).toEqual({ ok: false, reason: "Add 1 more eligible item to use this code." });
  });
});

describe("selectDiscounts (stacking)", () => {
  const lines: DiscountLine[] = [
    { productId: "a", collectionIds: [], quantity: 1, amountCents: 20_000 },
  ];
  const auto = discount({
    id: "auto",
    method: "AUTOMATIC",
    code: null,
    title: "Spend $150, save $15",
    type: "FIXED_AMOUNT",
    value: 1500,
  });

  it("applies the code and the automatic discount when both combine, the code on what's left", () => {
    const code = discount({ id: "code", value: 1000, combinesWithOthers: true });
    const result = selectDiscounts({
      lines,
      code,
      automatic: [{ ...auto, combinesWithOthers: true }],
      ctx: usd,
      subtotalBaseCents: 20_000,
    });
    expect(result.codeApplied).toBe(true);
    expect(result.applied.map((a) => [a.discount.id, a.amountCents])).toEqual([
      ["auto", 1500],
      ["code", 1850],
    ]);
  });

  it("keeps the bigger one when they don't combine, and says why the code wasn't used", () => {
    const small = discount({ id: "code", value: 500 }); // 5% = 10.00 < 15.00
    const result = selectDiscounts({
      lines,
      code: small,
      automatic: [auto],
      ctx: usd,
      subtotalBaseCents: 20_000,
    });
    expect(result.applied.map((a) => a.discount.id)).toEqual(["auto"]);
    expect(result.codeApplied).toBe(false);
    expect(result.codeMessage).toMatch(/better discount/);

    const big = discount({ id: "code", value: 2000 }); // 40.00 > 15.00
    const bigResult = selectDiscounts({
      lines,
      code: big,
      automatic: [auto],
      ctx: usd,
      subtotalBaseCents: 20_000,
    });
    expect(bigResult.applied.map((a) => a.discount.id)).toEqual(["code"]);
  });

  it("always combines free shipping", () => {
    const ship = discount({ id: "ship", type: "FREE_SHIPPING", value: null });
    const result = selectDiscounts({
      lines,
      code: ship,
      automatic: [auto],
      ctx: usd,
      subtotalBaseCents: 20_000,
    });
    expect(result.applied.map((a) => a.discount.id)).toEqual(["auto", "ship"]);
  });
});

describe("computeQuote", () => {
  const line = (overrides: Partial<QuoteLine>): QuoteLine => ({
    variantId: "v1",
    productId: "p1",
    collectionIds: [],
    quantity: 1,
    unitPriceCents: 5000,
    weightGrams: 300,
    ...overrides,
  });
  const base: QuoteInput = {
    lines: [
      line({}),
      line({ variantId: "v2", productId: "p2", quantity: 2, unitPriceCents: 1250 }),
    ],
    ctx: usd,
    pricesIncludeTax: false,
    code: null,
    codeError: null,
    codeInput: null,
    automatic: [],
    destination: { country: "US", region: "US-CA" },
    zones: ZONES,
    taxRates: TAX,
    selectedShippingRateId: null,
  };

  it("adds shipping and tax (including tax on shipping) on top of tax-exclusive prices", () => {
    const quote = computeQuote(base);
    expect(quote.subtotalCents).toBe(7500);
    // 75.00 reaches the free-shipping threshold of the cheapest rate.
    expect(quote.shipping).toMatchObject({ status: "ok", selected: { id: "std", priceCents: 0 } });
    expect(quote.taxCents).toBe(544); // 7.25% of 75.00, rounded per line: 363 + 181
    expect(quote.totalCents).toBe(7500 + 544);
    expect(quote.lines.reduce((s, l) => s + l.totalCents, 0)).toBe(quote.totalCents);
  });

  it("charges tax on the chosen paid shipping rate", () => {
    const quote = computeQuote({ ...base, selectedShippingRateId: "exp" });
    expect(quote.shippingCents).toBe(1595);
    expect(quote.taxCents).toBe(544 + 116);
    expect(quote.totalCents).toBe(7500 + 1595 + 660);
  });

  it("extracts tax from tax-inclusive prices without changing the total", () => {
    const quote = computeQuote({
      ...base,
      pricesIncludeTax: true,
      destination: { country: "DE", region: null },
    });
    expect(quote.shipping).toMatchObject({ status: "ok", selected: { id: "light" } });
    expect(quote.totalCents).toBe(7500 + 1295);
    // 19% VAT inside 50.00 and 25.00; this rate doesn't apply to shipping.
    expect(quote.taxCents).toBe(798 + 399);
  });

  it("records a free-shipping code with the shipping it saved", () => {
    const quote = computeQuote({
      ...base,
      lines: [line({ unitPriceCents: 2000 })],
      code: discount({ id: "ship", code: "FREESHIP", type: "FREE_SHIPPING", value: null }),
      codeInput: "FREESHIP",
    });
    expect(quote.shippingCents).toBe(0);
    expect(quote.discountCents).toBe(0);
    expect(quote.discounts).toEqual([
      {
        discountId: "ship",
        code: "FREESHIP",
        title: "Discount",
        type: "FREE_SHIPPING",
        amountCents: 695,
      },
    ]);
    expect(quote.code).toEqual({ input: "FREESHIP", applied: true, message: null });
  });

  it("waits for an address, and says when nobody ships there", () => {
    const noAddress = computeQuote({ ...base, destination: null });
    expect(noAddress.shipping).toEqual({ status: "needsAddress" });
    expect(noAddress.taxCents).toBe(0);
    expect(noAddress.totalCents).toBe(7500);

    const nowhere = computeQuote({ ...base, destination: { country: "JP", region: null } });
    expect(nowhere.shipping).toEqual({ status: "unavailable" });
  });

  it("passes the code error through", () => {
    const quote = computeQuote({ ...base, codeInput: "NOPE", codeError: "That code isn't valid." });
    expect(quote.code).toEqual({
      input: "NOPE",
      applied: false,
      message: "That code isn't valid.",
    });
  });

  it("computes the base-currency total for reports", () => {
    const quote = computeQuote({
      ...base,
      ctx: eur,
      destination: { country: "DE", region: null },
      lines: [line({ unitPriceCents: 4599 })],
    });
    expect(quote.baseTotalCents).toBe(Math.round(quote.totalCents / 0.92));
  });
});
