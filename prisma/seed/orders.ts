import type {
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  PrismaClient,
} from "../../src/generated/prisma/client";
import type { BrandConfig } from "../../src/lib/brand/schema";
import {
  convertFromBase,
  convertToBase,
  type CurrencyContext,
  type RoundingRule,
} from "../../src/lib/money/money";
import type { SeededVariant } from "./catalog";
import { DEMO_CURRENCIES, SHIPPING_ZONES, TAX_RATES } from "./commerce";
import type { Place, SeededCustomer } from "./people";
import type { Random } from "./random";

const DAY = 86_400_000;
const ORDER_COUNT = 200;
const EU = new Set(["DE", "FR", "NL", "BE", "ES", "IT", "IE", "AT", "PT", "DK", "SE", "FI"]);
const CARRIERS = [
  { carrier: "UPS", url: (n: string) => `https://www.ups.com/track?tracknum=${n}` },
  {
    carrier: "USPS",
    url: (n: string) => `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}`,
  },
  { carrier: "DHL", url: (n: string) => `https://www.dhl.com/en/express/tracking.html?AWB=${n}` },
];

const REVIEW_TEXT: Record<number, { title: string; body: string }[]> = {
  5: [
    {
      title: "Love it",
      body: "Exactly as described and beautifully made. I've already ordered another as a gift.",
    },
    {
      title: "Worth every penny",
      body: "The quality is obvious the moment you unbox it. Fast shipping too.",
    },
    {
      title: "My new favourite",
      body: "I use this every single day. Couldn't be happier with it.",
    },
  ],
  4: [
    {
      title: "Really nice",
      body: "Great quality and looks lovely. Slightly smaller than I expected, but I'd buy it again.",
    },
    {
      title: "Solid choice",
      body: "Well made and arrived quickly. The color is a touch different from the photos.",
    },
  ],
  3: [
    {
      title: "It's fine",
      body: "Does the job. Nice materials, but I expected a bit more for the price.",
    },
  ],
  2: [{ title: "Not for me", body: "The fit didn't work for me. Returns were easy, though." }],
  1: [
    {
      title: "Disappointed",
      body: "Mine arrived with a small defect. Customer service sorted it out quickly.",
    },
  ],
};

function currencyContexts(brand: BrandConfig): Map<string, CurrencyContext> {
  const base = brand.currency.base;
  const contexts = new Map<string, CurrencyContext>([
    [
      base,
      { code: base, locale: brand.currency.locale, rate: 1, rounding: "none", baseCode: base },
    ],
  ]);
  for (const c of DEMO_CURRENCIES) {
    contexts.set(c.code, {
      code: c.code,
      locale: brand.currency.locale,
      rate: Number(c.exchangeRate),
      rounding: c.rounding as RoundingRule,
      baseCode: base,
    });
  }
  return contexts;
}

function currencyFor(country: string, base: string): string {
  if (country === "GB") return "GBP";
  if (EU.has(country)) return "EUR";
  return base;
}

function shippingBaseCents(
  country: string,
  baseSubtotal: number,
  weightGrams: number,
  express: boolean,
  freeShip: boolean,
) {
  const zone = SHIPPING_ZONES.find((z) => (z.areas as readonly string[]).includes(country));
  if (!zone || freeShip) return { name: zone?.rates[0]?.name ?? "Standard", cents: 0 };
  const rates = zone.rates as readonly {
    name: string;
    type: string;
    priceCents: number;
    freeAboveCents?: number;
    minValue?: number;
    maxValue?: number;
  }[];
  const rate =
    (express && rates.find((r) => r.name === "Express")) ||
    rates.find(
      (r) =>
        r.type === "WEIGHT_BASED" &&
        weightGrams >= (r.minValue ?? 0) &&
        weightGrams <= (r.maxValue ?? Infinity),
    ) ||
    rates.find((r) => r.type === "FLAT")!;
  const free = rate.freeAboveCents !== undefined && baseSubtotal >= rate.freeAboveCents;
  return { name: rate.name, cents: free ? 0 : rate.priceCents };
}

function taxBps(place: Place): { bps: number; onShipping: boolean } {
  const rate =
    TAX_RATES.find((t) => t.region !== null && t.region === place.region) ??
    TAX_RATES.find((t) => t.country === place.country && t.region === null);
  return { bps: rate?.rateBps ?? 0, onShipping: true };
}

/** Split `total` across `weights` proportionally, giving the rounding remainder to the last share. */
function allocate(total: number, weights: number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  const shares = weights.map((w) => Math.floor((total * w) / sum));
  shares[shares.length - 1]! += total - shares.reduce((a, b) => a + b, 0);
  return shares;
}

export async function seedOrders(
  db: PrismaClient,
  rnd: Random,
  brand: BrandConfig,
  input: {
    variants: SeededVariant[];
    customers: SeededCustomer[];
    guestPlace: () => Place;
    discounts: { welcome: { id: string }; freeShip: { id: string } };
    weights: Map<string, number>;
  },
) {
  const now = Date.now();
  const contexts = currencyContexts(brand);
  const base = brand.currency.base;
  const sellable = input.variants.filter((v) => v.visible);
  // Popularity is per product, so spread it across that product's variants.
  const variantsPerProduct = new Map<string, number>();
  for (const v of sellable)
    variantsPerProduct.set(v.productId, (variantsPerProduct.get(v.productId) ?? 0) + 1);
  const popularity = sellable.map(
    (v) => [v, v.popularity / variantsPerProduct.get(v.productId)!] as const,
  );
  const ordersByCustomer = new Map<string, number>();
  const unitsSold = new Map<string, number>();
  const reviewed = new Set<string>();
  const reviews: Prisma.ReviewCreateManyInput[] = [];
  let welcomeUses = 0;
  let freeShipUses = 0;

  const placedTimes = Array.from({ length: ORDER_COUNT }, () => {
    const daysAgo = 89 * (1 - Math.sqrt(rnd.next())); // more orders recently: the store is growing
    const hour =
      rnd.weighted([
        [9, 2],
        [12, 3],
        [15, 3],
        [19, 4],
        [22, 2],
      ] as const) + rnd.next();
    const date = new Date(now - Math.floor(daysAgo) * DAY);
    date.setHours(Math.floor(hour), Math.floor((hour % 1) * 60), rnd.int(0, 59), 0);
    return Math.min(date.getTime(), now - rnd.int(5, 120) * 60_000);
  }).sort((a, b) => a - b);

  for (const [index, placedMs] of placedTimes.entries()) {
    const placedAt = new Date(placedMs);
    const ageDays = (now - placedMs) / DAY;

    // Customer: mostly registered (some loyal repeat buyers), some guests.
    const registered = rnd.chance(0.72);
    const customer: SeededCustomer = registered
      ? rnd.chance(0.45)
        ? rnd.pick(input.customers.slice(0, 15))
        : rnd.pick(input.customers)
      : {
          id: null,
          email: `guest${index + 1}@example.com`,
          name: "Guest Shopper",
          place: input.guestPlace(),
          phone: "+1 555 0100 0000",
        };
    const priorOrders = customer.id ? (ordersByCustomer.get(customer.id) ?? 0) : 0;
    const ctx = contexts.get(currencyFor(customer.place.country, base))!;

    // Lines.
    const lineCount = rnd.weighted([
      [1, 55],
      [2, 30],
      [3, 12],
      [4, 3],
    ] as const);
    const chosen = new Map<string, { variant: SeededVariant; quantity: number }>();
    while (chosen.size < lineCount) {
      const variant = rnd.weighted(popularity);
      if (!chosen.has(variant.id))
        chosen.set(variant.id, {
          variant,
          quantity: rnd.weighted([
            [1, 80],
            [2, 17],
            [3, 3],
          ] as const),
        });
    }
    const lines = [...chosen.values()].map(({ variant, quantity }) => {
      const unit = convertFromBase(variant.priceCents, ctx);
      return {
        variant,
        quantity,
        unit,
        gross: unit * quantity,
        weight: (input.weights.get(variant.productId) ?? 300) * quantity,
      };
    });
    const subtotal = lines.reduce((s, l) => s + l.gross, 0);
    const baseSubtotal = convertToBase(subtotal, ctx);

    // Discounts.
    const orderDiscounts: {
      discountId: string | null;
      code: string | null;
      title: string;
      type: "PERCENTAGE" | "FREE_SHIPPING" | "FIXED_AMOUNT";
      amountCents: number;
    }[] = [];
    let discount = 0;
    let freeShip = false;
    if (customer.id && priorOrders === 0 && rnd.chance(0.5)) {
      const amount = Math.round(subtotal * 0.1);
      discount += amount;
      welcomeUses++;
      orderDiscounts.push({
        discountId: input.discounts.welcome.id,
        code: "WELCOME10",
        title: "Welcome 10% off",
        type: "PERCENTAGE",
        amountCents: amount,
      });
    } else if (baseSubtotal >= 5000 && rnd.chance(0.08)) {
      freeShip = true;
      freeShipUses++;
      orderDiscounts.push({
        discountId: input.discounts.freeShip.id,
        code: "FREESHIP50",
        title: "Free shipping over $50",
        type: "FREE_SHIPPING",
        amountCents: 0,
      });
    }
    if (baseSubtotal >= 15000) {
      const amount = convertFromBase(1500, { ...ctx, rounding: "none" });
      discount += amount;
      orderDiscounts.push({
        discountId: null,
        code: null,
        title: "Spend $150, save $15",
        type: "FIXED_AMOUNT",
        amountCents: amount,
      });
    }

    const express = customer.place.country === "US" && rnd.chance(0.1);
    const shipping = shippingBaseCents(
      customer.place.country,
      baseSubtotal,
      lines.reduce((s, l) => s + l.weight, 0),
      express,
      freeShip,
    );
    const shippingCents = convertFromBase(shipping.cents, { ...ctx, rounding: "none" });
    if (freeShip) {
      const standard = shippingBaseCents(customer.place.country, 0, 500, false, false);
      orderDiscounts[orderDiscounts.length - 1]!.amountCents = convertFromBase(standard.cents, {
        ...ctx,
        rounding: "none",
      });
    }
    const tax = taxBps(customer.place);
    const taxable = subtotal - discount + (tax.onShipping ? shippingCents : 0);
    const taxCents = Math.round((taxable * tax.bps) / 10_000);
    const total = subtotal - discount + shippingCents + taxCents;
    const lineDiscounts = allocate(
      discount,
      lines.map((l) => l.gross),
    );
    const lineTaxes = allocate(
      Math.round(((subtotal - discount) * tax.bps) / 10_000),
      lines.map((l) => l.gross),
    );

    // Lifecycle.
    const paymentMethod: PaymentMethod = rnd.chance(0.06) ? "BANK_TRANSFER" : "STRIPE";
    let status: OrderStatus;
    let paymentStatus: PaymentStatus = "PAID";
    if (paymentMethod === "BANK_TRANSFER" && ageDays < 3) {
      status = "PENDING";
      paymentStatus = "AWAITING";
    } else if (rnd.chance(0.03)) {
      status = "CANCELLED";
      paymentStatus = "FAILED";
    } else if (ageDays < 1) status = "PAID";
    else if (ageDays < 3) status = "PROCESSING";
    else if (ageDays < 7) status = "SHIPPED";
    else status = rnd.chance(0.93) ? "DELIVERED" : "SHIPPED";

    const refund =
      status === "DELIVERED"
        ? rnd.weighted([
            [null, 92],
            ["full", 5],
            ["partial", 3],
          ] as const)
        : null;
    const paid = paymentStatus === "PAID";
    const paidAt = paid ? new Date(placedMs + rnd.int(1, 5) * 60_000) : null;
    const shippedAt =
      status === "SHIPPED" || status === "DELIVERED"
        ? new Date(placedMs + rnd.int(20, 50) * 3_600_000)
        : null;
    const deliveredAt =
      status === "DELIVERED" ? new Date(shippedAt!.getTime() + rnd.int(2, 5) * DAY) : null;
    const refundedLine = refund === "partial" ? lines[0]! : null;
    const refundedCents =
      refund === "full"
        ? total
        : refundedLine
          ? refundedLine.gross - lineDiscounts[0]! + lineTaxes[0]!
          : 0;
    if (refund === "full") paymentStatus = "REFUNDED";
    if (refund === "partial") paymentStatus = "PARTIALLY_REFUNDED";

    const address = {
      firstName: customer.name.split(" ")[0],
      lastName: customer.name.split(" ").slice(1).join(" ") || "Shopper",
      line1: `${rnd.int(1, 999)} Example Street`,
      city: customer.place.city,
      region: customer.place.region,
      postalCode: customer.place.postalCode,
      country: customer.place.country,
      phone: customer.phone,
    };
    const tracking = `1Z${rnd.int(100000, 999999)}${rnd.int(100000, 999999)}`;
    const carrier = rnd.pick(CARRIERS);

    const events: Prisma.OrderEventCreateWithoutOrderInput[] = [
      { type: "CREATED", message: "Order placed", createdAt: placedAt },
    ];
    if (paidAt)
      events.push({
        type: "PAID",
        message: `Payment received via ${paymentMethod === "STRIPE" ? "Stripe" : "bank transfer"}`,
        createdAt: paidAt,
      });
    if (status === "CANCELLED")
      events.push({
        type: "STATUS_CHANGED",
        message: "Payment failed; order cancelled",
        createdAt: new Date(placedMs + 30 * 60_000),
      });
    if (shippedAt)
      events.push({
        type: "SHIPPED",
        message: `Shipped with ${carrier.carrier} (${tracking})`,
        createdAt: shippedAt,
      });
    if (deliveredAt)
      events.push({
        type: "STATUS_CHANGED",
        message: "Marked as delivered",
        createdAt: deliveredAt,
      });

    const order = await db.order.create({
      data: {
        status,
        paymentStatus,
        paymentMethod,
        userId: customer.id,
        email: customer.email,
        phone: customer.phone,
        shippingAddress: address,
        billingAddress: address,
        currency: ctx.code,
        exchangeRate: String(ctx.rate),
        pricesIncludeTax: false,
        subtotalCents: subtotal,
        discountCents: discount,
        shippingCents,
        taxCents,
        totalCents: total,
        refundedCents,
        baseTotalCents: convertToBase(total, ctx),
        shippingMethodName: shipping.name,
        stripePaymentIntentId: paymentMethod === "STRIPE" && paid ? `pi_demo_${index + 1}` : null,
        placedAt,
        paidAt,
        shippedAt,
        deliveredAt,
        cancelledAt: status === "CANCELLED" ? new Date(placedMs + 30 * 60_000) : null,
        createdAt: placedAt,
        items: {
          create: lines.map((line, i) => ({
            variantId: line.variant.id,
            productId: line.variant.productId,
            categoryId: line.variant.categoryId,
            categoryName: line.variant.categoryName,
            productTitle: line.variant.productTitle,
            variantTitle: line.variant.title === "Default" ? null : line.variant.title,
            sku: line.variant.sku,
            imageUrl: line.variant.imageUrl,
            unitPriceCents: line.unit,
            unitCostCents: line.variant.costCents,
            quantity: line.quantity,
            discountCents: lineDiscounts[i]!,
            taxCents: lineTaxes[i]!,
            totalCents: line.gross - lineDiscounts[i]! + lineTaxes[i]!,
            refundedQuantity:
              refund === "full" ? line.quantity : refundedLine === line ? line.quantity : 0,
          })),
        },
        events: { create: events },
        shipments: shippedAt
          ? {
              create: {
                carrier: carrier.carrier,
                trackingNumber: tracking,
                trackingUrl: carrier.url(tracking),
                shippedAt,
              },
            }
          : undefined,
        discounts: { create: orderDiscounts },
      },
      include: { items: true },
    });

    for (const d of orderDiscounts) {
      if (d.discountId) {
        await db.discountRedemption.create({
          data: {
            discountId: d.discountId,
            orderId: order.id,
            email: customer.email,
            userId: customer.id,
            createdAt: placedAt,
          },
        });
      }
    }

    if (refund) {
      const refundedAt = new Date(deliveredAt!.getTime() + rnd.int(1, 6) * DAY);
      await db.refund.create({
        data: {
          orderId: order.id,
          amountCents: refundedCents,
          reason: refund === "full" ? "Customer return" : "Item returned",
          restock: true,
          status: "SUCCEEDED",
          stripeRefundId: `re_demo_${index + 1}`,
          createdAt: refundedAt,
          items: {
            create: order.items
              .filter((item) => item.refundedQuantity > 0)
              .map((item) => ({ orderItemId: item.id, quantity: item.refundedQuantity })),
          },
        },
      });
      await db.orderEvent.create({
        data: {
          orderId: order.id,
          type: "REFUNDED",
          message: `Refunded ${refund === "full" ? "in full" : "partially"}`,
          createdAt: refundedAt,
        },
      });
    }

    if (customer.id) ordersByCustomer.set(customer.id, priorOrders + 1);
    if (paid) {
      for (const item of order.items) {
        const sold = item.quantity - item.refundedQuantity;
        unitsSold.set(item.productId!, (unitsSold.get(item.productId!) ?? 0) + sold);
      }
    }

    // Reviews from registered customers on delivered orders.
    if (status === "DELIVERED" && customer.id) {
      for (const item of order.items) {
        const key = `${item.productId}:${customer.id}`;
        if (reviewed.has(key) || !rnd.chance(0.35)) continue;
        reviewed.add(key);
        const rating = rnd.weighted([
          [5, 55],
          [4, 28],
          [3, 10],
          [2, 4],
          [1, 3],
        ] as const);
        const text = rnd.pick(REVIEW_TEXT[rating]!);
        const createdAt = new Date(deliveredAt!.getTime() + rnd.int(1, 10) * DAY);
        const reviewStatus = rnd.weighted([
          ["APPROVED", 85],
          ["PENDING", 10],
          ["HIDDEN", 5],
        ] as const);
        reviews.push({
          productId: item.productId!,
          userId: customer.id,
          authorName: `${customer.name.split(" ")[0]} ${customer.name.split(" ")[1]?.[0] ?? ""}.`,
          rating,
          title: text.title,
          body: text.body,
          status: createdAt.getTime() > now ? "PENDING" : reviewStatus,
          isVerifiedPurchase: true,
          reply:
            rating <= 2 && reviewStatus === "APPROVED"
              ? "Thank you for letting us know. We've reached out by email to make this right."
              : null,
          repliedAt: rating <= 2 && reviewStatus === "APPROVED" ? createdAt : null,
          createdAt: createdAt.getTime() > now ? new Date(now) : createdAt,
        });
      }
    }
  }

  await db.review.createMany({ data: reviews });
  await db.discount.update({
    where: { id: input.discounts.welcome.id },
    data: { usageCount: welcomeUses },
  });
  await db.discount.update({
    where: { id: input.discounts.freeShip.id },
    data: { usageCount: freeShipUses },
  });

  // Denormalized counters.
  for (const [productId, units] of unitsSold) {
    await db.product.update({ where: { id: productId }, data: { unitsSold: units } });
  }
  const ratings = await db.review.groupBy({
    by: ["productId"],
    where: { status: "APPROVED" },
    _avg: { rating: true },
    _count: true,
  });
  for (const r of ratings) {
    await db.product.update({
      where: { id: r.productId },
      data: { ratingAvg: r._avg.rating, ratingCount: r._count },
    });
  }

  return { orders: ORDER_COUNT, reviews: reviews.length };
}
