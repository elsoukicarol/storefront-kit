import "server-only";

import { buildCategoryTree, ancestorsOf } from "@/lib/catalog/categories";
import { matchesRules, parseCollectionRules } from "@/lib/catalog/collection-rules";
import { normalizeCode, unavailableReason, type DiscountData } from "@/lib/checkout/discounts";
import type { QuoteLine } from "@/lib/checkout/quote";
import type { ShippingZoneData } from "@/lib/checkout/shipping";
import type { TaxRateData } from "@/lib/checkout/tax";
import type { CheckoutPaymentMethod } from "@/lib/checkout/schemas";
import type { Prisma } from "@/generated/prisma/client";
import type { CartViewLine } from "@/server/cart/cart";
import { db } from "@/server/db";

/** Store settings checkout needs. Read fresh: they change rarely, but must be right. */
export async function getCheckoutSettings() {
  const settings = await db.storeSettings.findUnique({
    where: { id: 1 },
    select: {
      pricesIncludeTax: true,
      checkoutReservationMinutes: true,
      alertEmail: true,
      alertOnNewOrder: true,
    },
  });
  return (
    settings ?? {
      pricesIncludeTax: false,
      checkoutReservationMinutes: 30,
      alertEmail: null,
      alertOnNewOrder: true,
    }
  );
}

export async function getShippingZones(): Promise<ShippingZoneData[]> {
  const zones = await db.shippingZone.findMany({
    orderBy: { position: "asc" },
    include: { rates: { where: { isActive: true }, orderBy: { position: "asc" } } },
  });
  return zones.map((z) => ({
    id: z.id,
    name: z.name,
    areas: z.areas,
    position: z.position,
    rates: z.rates.map((r) => ({
      id: r.id,
      name: r.name,
      type: r.type,
      priceCents: r.priceCents,
      minValue: r.minValue,
      maxValue: r.maxValue,
      freeAboveCents: r.freeAboveCents,
      position: r.position,
    })),
  }));
}

/** Countries that at least one shipping zone covers ("US-CA" counts as "US"). */
export function shippableCountries(zones: readonly ShippingZoneData[]): string[] {
  const codes = new Set<string>();
  for (const zone of zones) {
    if (zone.rates.length === 0) continue;
    for (const area of zone.areas) codes.add(area.slice(0, 2));
  }
  return [...codes];
}

export async function getTaxRates(): Promise<TaxRateData[]> {
  return db.taxRate.findMany({
    where: { isActive: true },
    select: { name: true, country: true, region: true, rateBps: true, appliesToShipping: true },
  });
}

// ───────────────────────── Discounts ─────────────────────────

const discountInclude = {
  products: { select: { productId: true } },
  collections: { select: { collectionId: true } },
} satisfies Prisma.DiscountInclude;

function toDiscountData(
  row: Prisma.DiscountGetPayload<{ include: typeof discountInclude }>,
): DiscountData {
  return {
    id: row.id,
    title: row.title,
    method: row.method,
    code: row.code,
    type: row.type,
    value: row.value,
    target: row.target,
    productIds: row.products.map((p) => p.productId),
    collectionIds: row.collections.map((c) => c.collectionId),
    minSubtotalCents: row.minSubtotalCents,
    usageLimit: row.usageLimit,
    usageCount: row.usageCount,
    perCustomerLimit: row.perCustomerLimit,
    buyQuantity: row.buyQuantity,
    getQuantity: row.getQuantity,
    getDiscountBps: row.getDiscountBps,
    combinesWithOthers: row.combinesWithOthers,
    startsAt: row.startsAt,
    endsAt: row.endsAt,
    isActive: row.isActive,
  };
}

/** How many orders this shopper has already used a discount on. */
async function customerUses(
  discountId: string,
  who: { email: string | null; userId: string | null },
): Promise<number> {
  const or: Prisma.DiscountRedemptionWhereInput[] = [];
  if (who.email) or.push({ email: who.email });
  if (who.userId) or.push({ userId: who.userId });
  if (or.length === 0) return 0;
  return db.discountRedemption.count({ where: { discountId, OR: or } });
}

/** Automatic discounts this shopper can get right now. */
export async function getAutomaticDiscounts(who: {
  email: string | null;
  userId: string | null;
}): Promise<DiscountData[]> {
  const now = new Date();
  const rows = await db.discount.findMany({
    where: {
      method: "AUTOMATIC",
      isActive: true,
      startsAt: { lte: now },
      OR: [{ endsAt: null }, { endsAt: { gt: now } }],
    },
    include: discountInclude,
    orderBy: { createdAt: "asc" },
  });
  const usable: DiscountData[] = [];
  for (const row of rows) {
    const discount = toDiscountData(row);
    const uses = discount.perCustomerLimit === null ? 0 : await customerUses(discount.id, who);
    if (!unavailableReason(discount, { now, customerUses: uses })) usable.push(discount);
  }
  return usable;
}

/** Look up a typed code. Either a usable discount or the reason it can't be used. */
export async function resolveDiscountCode(
  input: string | null,
  who: { email: string | null; userId: string | null },
): Promise<{ discount: DiscountData | null; error: string | null }> {
  if (!input) return { discount: null, error: null };
  const row = await db.discount.findFirst({
    where: { code: normalizeCode(input), method: "CODE" },
    include: discountInclude,
  });
  if (!row) return { discount: null, error: "That code isn't valid." };
  const discount = toDiscountData(row);
  const uses = discount.perCustomerLimit === null ? 0 : await customerUses(discount.id, who);
  const reason = unavailableReason(discount, { now: new Date(), customerUses: uses });
  return reason ? { discount: null, error: reason } : { discount, error: null };
}

// ───────────────────────── Lines ─────────────────────────

/**
 * Turn priced cart lines into quote lines: adds weights, and (only when a
 * discount targets collections) which collections each product is in,
 * including rule-based ones.
 */
export async function toQuoteLines(
  lines: readonly CartViewLine[],
  { needCollections }: { needCollections: boolean },
): Promise<QuoteLine[]> {
  const variants = await db.productVariant.findMany({
    where: { id: { in: lines.map((l) => l.variantId) } },
    select: { id: true, weightGrams: true },
  });
  const weights = new Map(variants.map((v) => [v.id, v.weightGrams ?? 0]));
  const collections = needCollections
    ? await collectionsByProduct([...new Set(lines.map((l) => l.productId))])
    : new Map<string, string[]>();

  return lines.map((l) => ({
    variantId: l.variantId,
    productId: l.productId,
    collectionIds: collections.get(l.productId) ?? [],
    quantity: l.quantity,
    unitPriceCents: l.unitPriceCents,
    weightGrams: weights.get(l.variantId) ?? 0,
  }));
}

async function collectionsByProduct(productIds: string[]): Promise<Map<string, string[]>> {
  const [products, manual, automatic, categories] = await Promise.all([
    db.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, tags: true, priceMinCents: true, categoryId: true },
    }),
    db.collectionProduct.findMany({
      where: { productId: { in: productIds } },
      select: { productId: true, collectionId: true },
    }),
    db.collection.findMany({ where: { type: "AUTOMATIC" }, select: { id: true, rules: true } }),
    db.category.findMany({
      select: { id: true, name: true, slug: true, parentId: true, position: true },
    }),
  ]);
  const tree = buildCategoryTree(categories);
  const result = new Map<string, string[]>(productIds.map((id) => [id, []]));
  for (const row of manual) result.get(row.productId)?.push(row.collectionId);
  for (const product of products) {
    const subject = {
      tags: product.tags,
      priceMinCents: product.priceMinCents,
      categorySlugs: product.categoryId
        ? ancestorsOf(tree, product.categoryId).map((c) => c.slug)
        : [],
    };
    for (const collection of automatic) {
      const rules = parseCollectionRules(collection.rules);
      if (rules && matchesRules(subject, rules)) result.get(product.id)?.push(collection.id);
    }
  }
  return result;
}

// ───────────────────────── Payment methods ─────────────────────────

export type PaymentMethodOption = {
  method: CheckoutPaymentMethod;
  displayName: string;
  instructions: string | null;
  /** Null when it can be used for this order, otherwise why not. */
  unavailable: string | null;
};

/**
 * The enabled payment methods, each marked usable or not for this order
 * (destination country, order total limits). Online payment is always
 * possible: env validation guarantees Stripe keys or the test provider.
 */
export async function getPaymentMethods(order: {
  country: string | null;
  baseTotalCents: number | null;
}): Promise<PaymentMethodOption[]> {
  const rows = await db.paymentMethodSetting.findMany({
    where: { isEnabled: true, method: { in: ["STRIPE", "CASH_ON_DELIVERY", "BANK_TRANSFER"] } },
    orderBy: { position: "asc" },
  });
  return rows.map((row) => {
    let unavailable: string | null = null;
    if (order.country && row.countries.length > 0 && !row.countries.includes(order.country)) {
      unavailable = "Not available for your shipping country.";
    } else if (
      order.baseTotalCents !== null &&
      row.minOrderCents !== null &&
      order.baseTotalCents < row.minOrderCents
    ) {
      unavailable = "Your order total is below the minimum for this method.";
    } else if (
      order.baseTotalCents !== null &&
      row.maxOrderCents !== null &&
      order.baseTotalCents > row.maxOrderCents
    ) {
      unavailable = "Your order total is above the maximum for this method.";
    }
    return {
      method: row.method as CheckoutPaymentMethod,
      displayName: row.displayName,
      instructions: row.instructions,
      unavailable,
    };
  });
}
