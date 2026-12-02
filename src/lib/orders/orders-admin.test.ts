import { describe, expect, it } from "vitest";

import { computeQuote } from "@/lib/checkout/quote";
import type { ShippingZoneData } from "@/lib/checkout/shipping";
import { customersCsv, normalizeTags, type CustomerExportRow } from "@/lib/customers/csv";
import {
  formatPercent,
  isValidArea,
  leavesAPaymentMethod,
  parseAreas,
  parsePercent,
  paymentMethodSettingSchema,
  shippingRateSchema,
  shippingZoneSchema,
  taxRateSchema,
} from "@/lib/settings/commerce";

import { dayRange, parseOrderQuery, totalRange } from "./admin-filters";
import { draftQuoteInput, MANUAL_ID } from "./draft";
import {
  checkRefund,
  itemRefundCents,
  shippingRefundCents,
  suggestRefundCents,
  type RefundableOrder,
} from "./refunds";
import { shipmentInputSchema, trackingUrl } from "./tracking";
import {
  availableActions,
  canTransition,
  paymentStatusAfterRefund,
  refundableCents,
  refundGoesThroughProvider,
  type WorkflowOrder,
} from "./workflow";

const order = (patch: Partial<WorkflowOrder> = {}): WorkflowOrder => ({
  status: "PAID",
  paymentStatus: "PAID",
  paymentMethod: "STRIPE",
  paymentProvider: "stripe",
  totalCents: 10_000,
  refundedCents: 0,
  ...patch,
});

describe("order workflow", () => {
  it("walks the happy path one step at a time", () => {
    expect(availableActions(order({ status: "PAID" }))).toMatchObject({
      markPaid: false,
      startProcessing: true,
      ship: true,
      markDelivered: false,
      cancel: true,
      refund: true,
    });
    expect(availableActions(order({ status: "PROCESSING" }))).toMatchObject({
      startProcessing: false,
      ship: true,
      cancel: true,
    });
    expect(availableActions(order({ status: "SHIPPED" }))).toMatchObject({
      ship: true, // another parcel
      markDelivered: true,
      cancel: false,
    });
    expect(availableActions(order({ status: "DELIVERED" }))).toMatchObject({
      ship: false,
      markDelivered: false,
      cancel: false,
      refund: true,
    });
    expect(canTransition(order({ status: "PAID" }), "PROCESSING")).toBe(true);
    expect(canTransition(order({ status: "PAID" }), "DELIVERED")).toBe(false);
  });

  it("only marks offline payments as paid by hand", () => {
    const unpaidOnline = order({ status: "PENDING", paymentStatus: "UNPAID" });
    expect(availableActions(unpaidOnline).markPaid).toBe(false);
    expect(availableActions(unpaidOnline).ship).toBe(false);

    const bank = order({
      status: "PENDING",
      paymentStatus: "AWAITING",
      paymentMethod: "BANK_TRANSFER",
      paymentProvider: null,
    });
    expect(availableActions(bank)).toMatchObject({ markPaid: true, ship: false, refund: false });

    // Cash on delivery ships first and is paid at the door.
    const cod = { ...bank, paymentMethod: "CASH_ON_DELIVERY" as const };
    expect(availableActions(cod)).toMatchObject({ markPaid: true, ship: true });
    expect(availableActions({ ...cod, status: "CANCELLED" })).toMatchObject({
      markPaid: false,
      ship: false,
      cancel: false,
    });
  });

  it("knows what's left to refund and how", () => {
    expect(refundableCents(order({ refundedCents: 2_500 }))).toBe(7_500);
    expect(refundableCents(order({ paymentStatus: "REFUNDED", refundedCents: 10_000 }))).toBe(0);
    expect(refundableCents(order({ paymentStatus: "AWAITING" }))).toBe(0);
    expect(refundGoesThroughProvider(order())).toBe(true);
    expect(
      refundGoesThroughProvider(order({ paymentMethod: "MANUAL", paymentProvider: null })),
    ).toBe(false);
    expect(paymentStatusAfterRefund(10_000, 0)).toBe("PAID");
    expect(paymentStatusAfterRefund(10_000, 1)).toBe("PARTIALLY_REFUNDED");
    expect(paymentStatusAfterRefund(10_000, 10_000)).toBe("REFUNDED");
  });
});

describe("refunds", () => {
  const refundable: RefundableOrder = {
    totalCents: 3_000 + 1_000 + 500 + 360, // items + shipping + shipping tax… see below
    refundedCents: 0,
    shippingCents: 500,
    taxCents: 360 + 40,
    pricesIncludeTax: false,
    items: [
      // 3 × 10.00 with tax 2.40 → 32.40 paid
      { id: "a", quantity: 3, refundedQuantity: 0, totalCents: 3_240, taxCents: 240 },
      // 1 × 10.00 with tax 1.20 → 11.20
      { id: "b", quantity: 1, refundedQuantity: 0, totalCents: 1_120, taxCents: 120 },
    ],
  };
  const full = { ...refundable, totalCents: 3_240 + 1_120 + 500 + 40 };

  it("splits a line so refunding unit by unit adds up exactly", () => {
    const item = { id: "x", quantity: 3, refundedQuantity: 0, totalCents: 1_000, taxCents: 0 };
    const parts = [0, 1, 2].map((already) => itemRefundCents(item, 1, already));
    expect(parts).toEqual([333, 334, 333]);
    expect(parts.reduce((a, b) => a + b, 0)).toBe(1_000);
    expect(itemRefundCents(item, 5, 2)).toBe(333); // capped at what's left
  });

  it("refunds shipping with its tax when prices exclude tax", () => {
    expect(shippingRefundCents(full)).toBe(540);
    expect(shippingRefundCents({ ...full, pricesIncludeTax: true })).toBe(500);
  });

  it("suggests an amount for the chosen items, capped at what's left", () => {
    expect(suggestRefundCents(full, [{ orderItemId: "a", quantity: 1 }], false)).toBe(1_080);
    expect(
      suggestRefundCents(
        full,
        [
          { orderItemId: "a", quantity: 3 },
          { orderItemId: "b", quantity: 1 },
        ],
        true,
      ),
    ).toBe(full.totalCents);
    expect(suggestRefundCents({ ...full, refundedCents: full.totalCents - 100 }, [], true)).toBe(
      100,
    );
  });

  it("rejects refunds beyond what's left", () => {
    const partly = {
      ...full,
      refundedCents: 1_120,
      items: full.items.map((i) => (i.id === "b" ? { ...i, refundedQuantity: 1 } : i)),
    };
    expect(
      checkRefund(partly, {
        items: [{ orderItemId: "b", quantity: 1 }],
        amountCents: 100,
        restock: true,
      }),
    ).toEqual({ "items.0": "This item was already refunded." });
    expect(
      checkRefund(partly, {
        items: [{ orderItemId: "a", quantity: 4 }],
        amountCents: partly.totalCents,
        restock: false,
      }),
    ).toEqual({
      "items.0": "Only 3 left to refund.",
      amountCents: "That's more than is left to refund.",
    });
    expect(
      checkRefund(partly, {
        items: [{ orderItemId: "zz", quantity: 1 }],
        amountCents: 1,
        restock: false,
      }),
    ).toEqual({ "items.0": "That item isn't part of this order." });
    expect(checkRefund(partly, { items: [], amountCents: 500, restock: true })).toEqual({
      restock: "Choose the items to put back in stock.",
    });
    expect(
      checkRefund(partly, {
        items: [{ orderItemId: "a", quantity: 1 }],
        amountCents: 1_080,
        restock: true,
      }),
    ).toBeNull();
  });
});

describe("shipment tracking", () => {
  const base = { orderId: "o1", carrierName: "", trackingUrl: "", notify: true };

  it("builds carrier links and prefers a pasted one", () => {
    const ups = shipmentInputSchema.parse({ ...base, carrier: "ups", trackingNumber: " 1Z 999 " });
    expect(trackingUrl(ups)).toBe("https://www.ups.com/track?tracknum=1Z%20999");
    const pasted = shipmentInputSchema.parse({
      ...base,
      carrier: "other",
      carrierName: "Local courier",
      trackingNumber: "A-1",
      trackingUrl: "https://courier.example/t/A-1",
    });
    expect(trackingUrl(pasted)).toBe("https://courier.example/t/A-1");
    expect(
      trackingUrl(
        shipmentInputSchema.parse({
          ...base,
          carrier: "other",
          carrierName: "X",
          trackingNumber: "1",
        }),
      ),
    ).toBeNull();
  });

  it("validates numbers, links and the carrier name", () => {
    const bad = shipmentInputSchema.safeParse({
      ...base,
      carrier: "other",
      trackingNumber: "<script>",
      trackingUrl: "javascript:alert(1)",
    });
    expect(bad.success).toBe(false);
    const paths = bad.error!.issues.map((i) => i.path.join("."));
    expect(paths).toEqual(expect.arrayContaining(["trackingNumber", "trackingUrl", "carrierName"]));
    expect(
      shipmentInputSchema.safeParse({
        ...base,
        carrier: "dhl",
        trackingNumber: "1",
        trackingUrl: "http://x.y",
      }).success,
    ).toBe(false);
  });
});

describe("order list filters", () => {
  it("reads order numbers with or without the prefix, else searches email", () => {
    expect(parseOrderQuery("#1042", "#")).toEqual({ number: 1042, email: null });
    expect(parseOrderQuery("SF-77", "SF-")).toEqual({ number: 77, email: null });
    expect(parseOrderQuery("1042", "SF-")).toEqual({ number: 1042, email: null });
    expect(parseOrderQuery(" Pat@Example.com ", "#")).toEqual({
      number: null,
      email: "pat@example.com",
    });
    expect(parseOrderQuery("", "#")).toEqual({ number: null, email: null });
  });

  it("turns days into an inclusive range and ignores nonsense", () => {
    expect(dayRange("2026-03-01", "2026-03-31")).toEqual({
      gte: new Date("2026-03-01T00:00:00Z"),
      lt: new Date("2026-04-01T00:00:00Z"),
    });
    expect(dayRange("2026-02-30", "yesterday")).toEqual({ gte: undefined, lt: undefined });
    expect(totalRange("50", "99.90", "USD")).toEqual({ gte: 5_000, lte: 9_990 });
    expect(totalRange("abc", "", "USD")).toEqual({ gte: undefined, lte: undefined });
  });
});

describe("shipping, tax and payment settings", () => {
  it("parses zone areas", () => {
    expect(parseAreas("us, ca\nUS-CA us de")).toEqual({
      areas: ["US", "CA", "US-CA", "DE"],
      invalid: [],
    });
    expect(parseAreas("XX, US-ZZ, DE-BY").invalid).toEqual(["XX", "US-ZZ", "DE-BY"]);
    expect(isValidArea("US-NY")).toBe(true);
    expect(shippingZoneSchema.safeParse({ id: null, name: "EU", areas: " " }).success).toBe(false);
    expect(shippingZoneSchema.parse({ id: null, name: " EU ", areas: "de fr" })).toEqual({
      id: null,
      name: "EU",
      areas: ["DE", "FR"],
    });
  });

  it("keeps only the fields a rate type uses", () => {
    const rate = {
      id: null,
      zoneId: "z",
      name: "Standard",
      priceCents: 500,
      minValue: 0,
      maxValue: 1_000,
      freeAboveCents: 5_000,
      isActive: true,
    };
    expect(shippingRateSchema.parse({ ...rate, type: "FLAT" })).toMatchObject({
      minValue: null,
      maxValue: null,
      freeAboveCents: 5_000,
    });
    expect(shippingRateSchema.parse({ ...rate, type: "LOCAL_PICKUP" }).freeAboveCents).toBeNull();
    const backwards = shippingRateSchema.safeParse({
      ...rate,
      type: "WEIGHT_BASED",
      minValue: 2_000,
    });
    expect(backwards.error?.issues[0]?.path).toEqual(["maxValue"]);
  });

  it("reads and writes percentages", () => {
    expect(parsePercent("20")).toBe(2_000);
    expect(parsePercent("7.25%")).toBe(725);
    expect(parsePercent("8,5")).toBe(850);
    expect(parsePercent("8.875")).toBeNull();
    expect(parsePercent("120")).toBeNull();
    expect(formatPercent(725)).toBe("7.25%");
    expect(formatPercent(2_000)).toBe("20%");
    expect(formatPercent(850)).toBe("8.5%");
  });

  it("validates tax regions and payment method settings", () => {
    const tax = {
      id: null,
      name: "Sales tax",
      rateBps: 725,
      appliesToShipping: false,
      isActive: true,
    };
    expect(taxRateSchema.safeParse({ ...tax, country: "US", region: "US-CA" }).success).toBe(true);
    expect(taxRateSchema.safeParse({ ...tax, country: "US", region: "CA" }).success).toBe(false);
    expect(taxRateSchema.parse({ ...tax, country: "DE", region: "" }).region).toBeNull();

    const bank = {
      method: "BANK_TRANSFER",
      isEnabled: true,
      displayName: "Bank transfer",
      instructions: "",
      minOrderCents: null,
      maxOrderCents: null,
      countries: [],
    };
    expect(paymentMethodSettingSchema.safeParse(bank).error?.issues[0]?.path).toEqual([
      "instructions",
    ]);
    expect(paymentMethodSettingSchema.safeParse({ ...bank, isEnabled: false }).success).toBe(true);
    expect(
      leavesAPaymentMethod(
        { STRIPE: false, BANK_TRANSFER: true },
        { method: "BANK_TRANSFER", isEnabled: false },
      ),
    ).toBe(false);
    expect(
      leavesAPaymentMethod(
        { STRIPE: true, BANK_TRANSFER: true },
        { method: "BANK_TRANSFER", isEnabled: false },
      ),
    ).toBe(true);
  });
});

describe("customers export", () => {
  const row = (patch: Partial<CustomerExportRow>): CustomerExportRow => ({
    email: "a@example.com",
    name: "Ann",
    phone: null,
    isActive: true,
    marketingConsent: true,
    marketingConsentAt: new Date("2026-01-02T10:00:00Z"),
    tags: ["vip"],
    orderCount: 2,
    totalSpentCents: 12_345,
    lastOrderAt: new Date("2026-03-04T10:00:00Z"),
    createdAt: new Date("2025-12-01T10:00:00Z"),
    ...patch,
  });

  it("the marketing list only has people who agreed and are active", () => {
    const csv = customersCsv(
      [
        row({}),
        row({ email: "no@example.com", marketingConsent: false }),
        row({ email: "off@example.com", isActive: false }),
      ],
      "marketing",
      "USD",
    );
    expect(csv.trim().split(/\r?\n/)).toEqual([
      "email,name,consented_at",
      "a@example.com,Ann,2026-01-02",
    ]);
  });

  it("the full export states consent for everyone", () => {
    const csv = customersCsv(
      [row({ marketingConsent: false, marketingConsentAt: null })],
      "all",
      "USD",
    );
    const [header, line] = csv.trim().split(/\r?\n/);
    expect(header).toContain("marketing_consent");
    expect(line).toBe("a@example.com,Ann,,active,no,,vip,2,123.45,2026-03-04,2025-12-01");
  });

  it("normalizes tags", () => {
    expect(normalizeTags(["VIP", " wholesale ", "vip", "", "big   spender"])).toEqual([
      "big spender",
      "vip",
      "wholesale",
    ]);
  });
});

describe("draft orders", () => {
  const ctx = { code: "USD", locale: "en-US", rate: 1, rounding: "none" as const, baseCode: "USD" };
  const lines = [
    {
      variantId: "v1",
      productId: "p1",
      collectionIds: [],
      quantity: 2,
      unitPriceCents: 2_000,
      weightGrams: 100,
    },
  ];
  const zones: ShippingZoneData[] = [
    {
      id: "z",
      name: "US",
      areas: ["US"],
      position: 0,
      rates: [
        {
          id: "std",
          name: "Standard",
          type: "FLAT",
          priceCents: 700,
          minValue: null,
          maxValue: null,
          freeAboveCents: null,
          position: 0,
        },
      ],
    },
  ];
  const taxRates = [
    { name: "CA tax", country: "US", region: "US-CA", rateBps: 1_000, appliesToShipping: true },
  ];
  const quote = (patch: Partial<Parameters<typeof draftQuoteInput>[0]>) =>
    computeQuote(
      draftQuoteInput({
        lines,
        ctx,
        pricesIncludeTax: false,
        destination: { country: "US", region: "US-CA" },
        zones,
        taxRates,
        shipping: { kind: "rate", rateId: "std" },
        discountCents: 0,
        discountReason: null,
        ...patch,
      }),
    );

  it("prices a draft like checkout does", () => {
    const q = quote({});
    expect(q).toMatchObject({
      subtotalCents: 4_000,
      shippingCents: 700,
      taxCents: 470,
      totalCents: 5_170,
    });
    expect(q.shipping.status === "ok" && q.shipping.selected.id).toBe("std");
  });

  it("supports a custom shipping price, no shipping, and a manual discount", () => {
    const custom = quote({ shipping: { kind: "custom", name: "Courier", amountCents: 1_000 } });
    expect(custom.shippingCents).toBe(1_000);
    expect(custom.shipping.status === "ok" && custom.shipping.selected).toMatchObject({
      id: MANUAL_ID,
      name: "Courier",
    });
    expect(quote({ shipping: { kind: "none" } }).shippingCents).toBe(0);

    const discounted = quote({ discountCents: 1_000, discountReason: "Friends & family" });
    expect(discounted.discountCents).toBe(1_000);
    expect(discounted.discounts).toEqual([
      expect.objectContaining({ title: "Friends & family", amountCents: 1_000 }),
    ]);
    // Tax is on the discounted items: (4000 − 1000 + 700) × 10%.
    expect(discounted.taxCents).toBe(370);
  });
});
