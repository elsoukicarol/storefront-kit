import "server-only";

import { randomBytes } from "node:crypto";

import { Prisma } from "@/generated/prisma/client";
import { computeQuote, type Quote } from "@/lib/checkout/quote";
import type { CurrencyContext } from "@/lib/money/money";
import {
  draftQuoteInput,
  MANUAL_ID,
  type DraftOrderData,
  type PriceableDraft,
} from "@/lib/orders/draft";
import { UserFacingError } from "@/server/admin/action";
import { audit } from "@/server/audit/log";
import type { CurrentUser } from "@/server/auth/session";
import { getCheckoutSettings, getShippingZones, getTaxRates } from "@/server/checkout/data";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { afterOrderConfirmed } from "@/server/orders/lifecycle";
import { returnToStock, takeFromStock } from "@/server/orders/stock";
import { paymentProvider } from "@/server/providers/payments";
import { getBrand } from "@/server/settings/brand";

/** Stripe Checkout sessions last at most 24 hours. */
const LINK_HOURS = 24;
const RESERVATION_GRACE_MINUTES = 10;

async function baseCurrency(): Promise<CurrencyContext> {
  const brand = await getBrand();
  return {
    code: brand.currency.base,
    locale: brand.currency.locale,
    rate: 1,
    rounding: "none",
    baseCode: brand.currency.base,
  };
}

const variantSelect = {
  id: true,
  title: true,
  isDefault: true,
  sku: true,
  priceCents: true,
  costCents: true,
  weightGrams: true,
  stock: true,
  image: { select: { media: { select: { url: true } } } },
  product: {
    select: {
      id: true,
      title: true,
      status: true,
      allowBackorder: true,
      categoryId: true,
      category: { select: { name: true } },
      images: {
        orderBy: { position: "asc" },
        take: 1,
        select: { media: { select: { url: true } } },
      },
    },
  },
} satisfies Prisma.ProductVariantSelect;

export type PricedDraft = {
  quote: Quote;
  lines: (PriceableDraft["lines"][number] & {
    variant: Prisma.ProductVariantGetPayload<{ select: typeof variantSelect }>;
  })[];
  /** Rates the address qualifies for, for the shipping picker. */
  shippingOptions: { id: string; name: string; priceCents: number }[];
  /** Set when the chosen store rate doesn't cover the address. */
  shippingError: string | null;
};

/**
 * Price a draft with the checkout calculation (base currency, no automatic
 * discounts or codes; staff set any discount by hand). Throws a
 * UserFacingError for products that can't be sold.
 */
export async function priceDraft(data: PriceableDraft): Promise<PricedDraft> {
  const ids = [...new Set(data.lines.map((l) => l.variantId))];
  if (ids.length !== data.lines.length) {
    throw new UserFacingError("Each product can only be added once. Change the quantity instead.");
  }
  const [variants, zones, taxRates, settings, ctx] = await Promise.all([
    db.productVariant.findMany({ where: { id: { in: ids } }, select: variantSelect }),
    getShippingZones(),
    getTaxRates(),
    getCheckoutSettings(),
    baseCurrency(),
  ]);
  const byId = new Map(variants.map((v) => [v.id, v]));
  const lines = data.lines.map((line) => {
    const variant = byId.get(line.variantId);
    if (!variant || variant.product.status === "ARCHIVED") {
      throw new UserFacingError(
        "A product in this order is no longer available. Remove it to continue.",
      );
    }
    return { ...line, variant };
  });

  const destination = {
    country: data.shippingAddress.country,
    region: data.shippingAddress.region,
  };
  const quote = computeQuote(
    draftQuoteInput({
      lines: lines.map((l) => ({
        variantId: l.variantId,
        productId: l.variant.product.id,
        collectionIds: [],
        quantity: l.quantity,
        unitPriceCents: l.variant.priceCents,
        weightGrams: l.variant.weightGrams ?? 0,
      })),
      ctx,
      pricesIncludeTax: settings.pricesIncludeTax,
      destination,
      zones,
      taxRates,
      shipping: data.shipping,
      discountCents: data.discountCents,
      discountReason: data.discountReason,
    }),
  );

  // What the store's own rates offer this address (for the picker), whatever was chosen.
  const storeRates = computeQuote(
    draftQuoteInput({
      lines: [],
      ctx,
      pricesIncludeTax: settings.pricesIncludeTax,
      destination,
      zones,
      taxRates,
      shipping: { kind: "rate", rateId: "" },
      discountCents: 0,
      discountReason: null,
    }),
  );
  const shippingOptions =
    storeRates.shipping.status === "ok"
      ? storeRates.shipping.options.map((o) => ({
          id: o.id,
          name: o.name,
          priceCents: o.priceCents,
        }))
      : [];

  const shippingError =
    data.shipping.kind === "rate" &&
    (quote.shipping.status !== "ok" || quote.shipping.selected.id !== data.shipping.rateId)
      ? "Choose a shipping option for this address."
      : null;
  return { quote, lines, shippingOptions, shippingError };
}

/** Create or update a draft. Drafts hold no stock until they're sent or paid. */
export async function saveDraftOrder(
  data: DraftOrderData,
  actor: CurrentUser,
): Promise<{ id: string; number: number }> {
  const { quote, lines, shippingError } = await priceDraft(data);
  if (shippingError || quote.shipping.status !== "ok") {
    throw new UserFacingError("That shipping rate doesn't cover this address. Choose another.", {
      shipping: shippingError ?? "Choose a shipping option for this address.",
    });
  }
  const shipping = quote.shipping.selected;

  // Link the order to the customer's account when there is one.
  const customer = data.customerId
    ? await db.user.findUnique({ where: { id: data.customerId }, select: { id: true } })
    : await db.user.findUnique({ where: { email: data.email }, select: { id: true } });

  const fields = {
    userId: customer?.id ?? null,
    email: data.email,
    phone: data.shippingAddress.phone,
    shippingAddress: data.shippingAddress,
    billingAddress: data.shippingAddress,
    currency: quote.currency,
    exchangeRate: new Prisma.Decimal(1),
    pricesIncludeTax: quote.pricesIncludeTax,
    subtotalCents: quote.subtotalCents,
    discountCents: quote.discountCents,
    shippingCents: quote.shippingCents,
    taxCents: quote.taxCents,
    totalCents: quote.totalCents,
    baseTotalCents: quote.baseTotalCents,
    shippingMethodName: data.shipping.kind === "none" ? null : shipping.name,
    shippingRateId: shipping.id === MANUAL_ID ? null : shipping.id,
    customerNote: data.customerNote,
  } satisfies Prisma.OrderUncheckedUpdateInput;
  const quoteLines = new Map(quote.lines.map((l) => [l.variantId, l]));

  return db.$transaction(async (tx) => {
    let order: { id: string; number: number };
    if (data.orderId) {
      const existing = await tx.order.findUnique({
        where: { id: data.orderId },
        select: { status: true },
      });
      if (existing?.status !== "DRAFT") {
        throw new UserFacingError("Only draft orders can be edited.");
      }
      order = await tx.order.update({
        where: { id: data.orderId },
        data: fields,
        select: { id: true, number: true },
      });
      await tx.orderItem.deleteMany({ where: { orderId: order.id } });
      await tx.orderDiscount.deleteMany({ where: { orderId: order.id } });
    } else {
      order = await tx.order.create({
        data: {
          ...fields,
          status: "DRAFT",
          paymentStatus: "UNPAID",
          paymentMethod: "MANUAL",
          source: "ADMIN",
          createdById: actor.id,
          accessToken: randomBytes(24).toString("base64url"),
        },
        select: { id: true, number: true },
      });
    }

    await tx.orderItem.createMany({
      data: lines.map(({ variant, quantity, variantId }) => {
        const amounts = quoteLines.get(variantId)!;
        return {
          orderId: order.id,
          variantId,
          productId: variant.product.id,
          categoryId: variant.product.categoryId,
          categoryName: variant.product.category?.name ?? null,
          productTitle: variant.product.title,
          variantTitle: variant.isDefault ? null : variant.title,
          sku: variant.sku,
          imageUrl: variant.image?.media.url ?? variant.product.images[0]?.media.url ?? null,
          unitPriceCents: variant.priceCents,
          unitCostCents: variant.costCents,
          quantity,
          discountCents: amounts.discountCents,
          taxCents: amounts.taxCents,
          totalCents: amounts.totalCents,
        };
      }),
    });
    for (const applied of quote.discounts) {
      await tx.orderDiscount.create({
        data: {
          orderId: order.id,
          discountId: null,
          code: null,
          title: applied.title,
          type: applied.type,
          amountCents: applied.amountCents,
        },
      });
    }
    await tx.orderEvent.create({
      data: {
        orderId: order.id,
        type: data.orderId ? "DRAFT_UPDATED" : "CREATED",
        message: data.orderId ? "Draft updated." : `Draft order created by ${actor.email}.`,
        actorId: actor.id,
      },
    });
    await audit(
      actor,
      {
        action: data.orderId ? "order.draftUpdate" : "order.draftCreate",
        entityType: "order",
        entityId: order.id,
        summary: `${data.orderId ? "Updated" : "Created"} draft order ${order.number} for ${data.email}`,
      },
      tx,
    );
    return order;
  });
}

async function lockDraft(tx: Prisma.TransactionClient, orderId: string) {
  const [row] = await tx.$queryRaw<{ status: string; number: number }[]>`
    SELECT status, number FROM "Order" WHERE id = ${orderId} FOR UPDATE`;
  if (!row) throw new UserFacingError("That order no longer exists.");
  if (row.status !== "DRAFT") {
    throw new UserFacingError("This order is no longer a draft. Reload to see its latest state.");
  }
  const items = await tx.orderItem.findMany({
    where: { orderId },
    select: {
      variantId: true,
      quantity: true,
      productTitle: true,
      variant: { select: { product: { select: { allowBackorder: true } } } },
    },
  });
  return { number: row.number, items };
}

async function reserve(tx: Prisma.TransactionClient, orderId: string) {
  const { number, items } = await lockDraft(tx, orderId);
  const soldOut = await takeFromStock(
    tx,
    orderId,
    items.flatMap((i) =>
      i.variantId && i.variant
        ? [
            {
              variantId: i.variantId,
              quantity: i.quantity,
              title: i.productTitle,
              allowBackorder: i.variant.product.allowBackorder,
            },
          ]
        : [],
    ),
  );
  if (soldOut) {
    throw new UserFacingError(
      `There isn't enough stock of ${soldOut} for this order. Adjust the quantity or restock it first.`,
    );
  }
  if (items.some((i) => !i.variantId)) {
    throw new UserFacingError("A product in this order was deleted. Remove it to continue.");
  }
  return number;
}

/**
 * Turn a draft into a pending order with an online payment link (valid 24
 * hours) and email it to the customer. Stock is held until the link expires.
 */
export async function sendPaymentLink(
  orderId: string,
  actor: CurrentUser,
): Promise<{ url: string; expiresAt: Date }> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + LINK_HOURS * 3_600_000);
  const order = await db.$transaction(
    async (tx) => {
      const number = await reserve(tx, orderId);
      return tx.order
        .update({
          where: { id: orderId },
          data: {
            status: "PENDING",
            paymentStatus: "UNPAID",
            paymentMethod: "STRIPE",
            placedAt: now,
            reservationExpiresAt: new Date(
              expiresAt.getTime() + RESERVATION_GRACE_MINUTES * 60_000,
            ),
          },
          select: {
            id: true,
            number: true,
            email: true,
            currency: true,
            accessToken: true,
            taxCents: true,
            shippingCents: true,
            shippingMethodName: true,
            pricesIncludeTax: true,
            discountCents: true,
            discounts: { select: { title: true } },
            items: {
              select: {
                productTitle: true,
                variantTitle: true,
                quantity: true,
                unitPriceCents: true,
                imageUrl: true,
              },
            },
          },
        })
        .then((o) => ({ ...o, number }));
    },
    { timeout: 15_000 },
  );

  const siteUrl = env().NEXT_PUBLIC_SITE_URL;
  const orderUrl = new URL(`/order/${order.accessToken}`, siteUrl).toString();
  try {
    const provider = paymentProvider();
    const session = await provider.createCheckoutSession({
      orderId: order.id,
      orderNumber: order.number,
      currency: order.currency,
      email: order.email,
      lineItems: order.items.map((item) => ({
        name: item.variantTitle ? `${item.productTitle} – ${item.variantTitle}` : item.productTitle,
        quantity: item.quantity,
        unitAmountCents: item.unitPriceCents,
        imageUrl: item.imageUrl ? new URL(item.imageUrl, siteUrl).toString() : null,
      })),
      taxCents: order.pricesIncludeTax ? 0 : order.taxCents,
      shipping:
        order.shippingCents > 0 || order.shippingMethodName
          ? { name: order.shippingMethodName ?? "Shipping", amountCents: order.shippingCents }
          : null,
      discount:
        order.discountCents > 0
          ? {
              name: order.discounts.map((d) => d.title).join(" + ") || "Discount",
              amountCents: order.discountCents,
            }
          : null,
      expiresAt,
      successUrl: `${orderUrl}?from=checkout`,
      cancelUrl: orderUrl,
    });
    await db.$transaction(async (tx) => {
      await tx.order.update({
        where: { id: order.id },
        data: {
          stripeCheckoutSessionId: session.id,
          paymentProvider: provider.id,
          paymentLinkUrl: session.url,
        },
      });
      await tx.orderEvent.create({
        data: {
          orderId: order.id,
          type: "PAYMENT_LINK",
          message: `Payment link created by ${actor.email}; stock is held until it expires.`,
          actorId: actor.id,
        },
      });
      await audit(
        actor,
        {
          action: "order.paymentLink",
          entityType: "order",
          entityId: order.id,
          summary: `Sent a payment link for order ${order.number} to ${order.email}`,
        },
        tx,
      );
    });
    return { url: session.url, expiresAt };
  } catch (error) {
    console.error(`[drafts] could not create a payment link for order ${order.id}`, error);
    // Back to a draft, with its stock released.
    await db.$transaction(async (tx) => {
      await returnToStock(tx, order.id, "all", "ORDER_CANCELLED", actor.id);
      await tx.order.update({
        where: { id: order.id },
        data: {
          status: "DRAFT",
          paymentMethod: "MANUAL",
          placedAt: null,
          reservationExpiresAt: null,
        },
      });
    });
    throw new UserFacingError(
      "The payment provider couldn't create a payment link. The order is still a draft; try again in a moment.",
    );
  }
}

/** The customer paid some other way (cash, card terminal, transfer): place the order as paid. */
export async function markDraftPaid(orderId: string, actor: CurrentUser): Promise<void> {
  await db.$transaction(
    async (tx) => {
      const number = await reserve(tx, orderId);
      const now = new Date();
      await tx.order.update({
        where: { id: orderId },
        data: {
          status: "PAID",
          paymentStatus: "PAID",
          paymentMethod: "MANUAL",
          placedAt: now,
          paidAt: now,
        },
      });
      await tx.orderEvent.create({
        data: {
          orderId,
          type: "PAID",
          message: `Payment recorded by ${actor.email}; the order is placed.`,
          actorId: actor.id,
        },
      });
      await afterOrderConfirmed(tx, orderId);
      await audit(
        actor,
        {
          action: "order.draftPaid",
          entityType: "order",
          entityId: orderId,
          summary: `Recorded payment for draft order ${number}`,
        },
        tx,
      );
    },
    { timeout: 15_000 },
  );
}

export async function deleteDraft(orderId: string, actor: CurrentUser): Promise<void> {
  await db.$transaction(async (tx) => {
    const { number } = await lockDraft(tx, orderId);
    await tx.order.delete({ where: { id: orderId } });
    await audit(
      actor,
      {
        action: "order.draftDelete",
        entityType: "order",
        entityId: orderId,
        summary: `Deleted draft order ${number}`,
      },
      tx,
    );
  });
}
