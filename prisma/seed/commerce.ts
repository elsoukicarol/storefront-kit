import type { PrismaClient } from "../../src/generated/prisma/client";
import type { BrandConfig } from "../../src/lib/brand/schema";

/** Demo exchange rates. Owners set real ones in Admin → Settings → Currencies. */
export const DEMO_CURRENCIES = [
  { code: "EUR", exchangeRate: "0.92", rounding: "x.99", position: 1 },
  { code: "GBP", exchangeRate: "0.79", rounding: "x.99", position: 2 },
] as const;

export const SHIPPING_ZONES = [
  {
    name: "United States",
    areas: ["US"],
    rates: [
      { name: "Standard", type: "FLAT", priceCents: 695, freeAboveCents: 7500 },
      { name: "Express", type: "FLAT", priceCents: 1595 },
      { name: "Local pickup", type: "LOCAL_PICKUP", priceCents: 0 },
    ],
  },
  {
    name: "Canada",
    areas: ["CA"],
    rates: [{ name: "Standard", type: "FLAT", priceCents: 1495, freeAboveCents: 15000 }],
  },
  {
    name: "United Kingdom",
    areas: ["GB"],
    rates: [{ name: "Standard", type: "FLAT", priceCents: 1195, freeAboveCents: 12000 }],
  },
  {
    name: "Europe",
    areas: ["DE", "FR", "NL", "BE", "ES", "IT", "IE", "AT", "PT", "DK", "SE", "FI"],
    rates: [
      {
        name: "Standard (up to 1 kg)",
        type: "WEIGHT_BASED",
        priceCents: 1295,
        minValue: 0,
        maxValue: 1000,
      },
      {
        name: "Standard (1–5 kg)",
        type: "WEIGHT_BASED",
        priceCents: 2495,
        minValue: 1001,
        maxValue: 5000,
      },
    ],
  },
] as const;

export const TAX_RATES = [
  { name: "California sales tax", country: "US", region: "US-CA", rateBps: 725 },
  { name: "New York sales tax", country: "US", region: "US-NY", rateBps: 888 },
  { name: "Texas sales tax", country: "US", region: "US-TX", rateBps: 625 },
  { name: "Washington sales tax", country: "US", region: "US-WA", rateBps: 650 },
  { name: "Canada GST", country: "CA", region: null, rateBps: 500 },
  { name: "UK VAT", country: "GB", region: null, rateBps: 2000 },
  { name: "Germany VAT", country: "DE", region: null, rateBps: 1900 },
  { name: "France VAT", country: "FR", region: null, rateBps: 2000 },
  { name: "Netherlands VAT", country: "NL", region: null, rateBps: 2100 },
  { name: "Spain VAT", country: "ES", region: null, rateBps: 2100 },
  { name: "Italy VAT", country: "IT", region: null, rateBps: 2200 },
  { name: "Ireland VAT", country: "IE", region: null, rateBps: 2300 },
] as const;

export async function seedCommerce(
  db: PrismaClient,
  brand: BrandConfig,
  productIds: Map<string, string>,
) {
  await db.storeSettings.create({
    data: { id: 1, isLive: true, alertEmail: brand.contact.email },
  });

  await db.currency.createMany({ data: DEMO_CURRENCIES.map((c) => ({ ...c })) });

  const { stripe, cashOnDelivery, bankTransfer } = brand.payments;
  await db.paymentMethodSetting.createMany({
    data: [
      {
        method: "STRIPE",
        isEnabled: stripe.enabled,
        displayName: "Card, wallets and more",
        position: 0,
      },
      {
        method: "CASH_ON_DELIVERY",
        isEnabled: cashOnDelivery.enabled,
        displayName: "Cash on delivery",
        instructions: cashOnDelivery.instructions ?? null,
        countries: ["US"],
        maxOrderCents: 30000,
        position: 1,
      },
      {
        method: "BANK_TRANSFER",
        isEnabled: bankTransfer.enabled,
        displayName: "Bank transfer",
        instructions: bankTransfer.instructions ?? null,
        position: 2,
      },
    ],
  });

  for (const [position, zone] of SHIPPING_ZONES.entries()) {
    await db.shippingZone.create({
      data: {
        name: zone.name,
        areas: [...zone.areas],
        position,
        rates: { create: zone.rates.map((rate, i) => ({ ...rate, position: i })) },
      },
    });
  }

  await db.taxRate.createMany({ data: TAX_RATES.map((t) => ({ ...t })) });

  const day = 86_400_000;
  const welcome = await db.discount.create({
    data: {
      title: "Welcome 10% off",
      method: "CODE",
      code: "WELCOME10",
      type: "PERCENTAGE",
      value: 1000,
      perCustomerLimit: 1,
      combinesWithOthers: true,
    },
  });
  const freeShip = await db.discount.create({
    data: {
      title: "Free shipping over $50",
      method: "CODE",
      code: "FREESHIP50",
      type: "FREE_SHIPPING",
      minSubtotalCents: 5000,
      combinesWithOthers: true,
    },
  });
  await db.discount.create({
    data: {
      title: "Socks: buy 2, get 1 free",
      method: "CODE",
      code: "SOCKS3FOR2",
      type: "BUY_X_GET_Y",
      target: "PRODUCTS",
      buyQuantity: 2,
      getQuantity: 1,
      getDiscountBps: 10000,
      products: { create: [{ productId: productIds.get("crew-socks-3-pack")! }] },
    },
  });
  await db.discount.create({
    data: {
      title: "Summer sale 25%",
      method: "CODE",
      code: "SUMMER25",
      type: "PERCENTAGE",
      value: 2500,
      startsAt: new Date(Date.now() - 150 * day),
      endsAt: new Date(Date.now() - 100 * day),
    },
  });
  await db.discount.create({
    data: {
      title: "Spend $150, save $15",
      method: "AUTOMATIC",
      type: "FIXED_AMOUNT",
      value: 1500,
      minSubtotalCents: 15000,
    },
  });

  return { welcome, freeShip };
}
