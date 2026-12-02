import "server-only";

import { randomBytes } from "node:crypto";

import { after } from "next/server";

import type { CheckoutAddress } from "@/lib/account/schemas";
import type { CartLine } from "@/lib/cart/cart";
import type { PlaceOrderData } from "@/lib/checkout/schemas";
import type { CurrencyContext } from "@/lib/money/money";
import { Prisma } from "@/generated/prisma/client";
import type { CurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { sendNewOrderEmails } from "@/server/orders/emails";
import {
  afterOrderConfirmed,
  releaseExpiredReservations,
  releaseUnpaidOrder,
} from "@/server/orders/lifecycle";
import { paymentProvider, providerFor } from "@/server/providers/payments";

import { getCheckoutSettings } from "./data";
import { quoteCheckout, type CheckoutQuote } from "./quote";

/** Something the shopper can fix (or needs to review) before trying again. */
export type PlaceOrderFailure = {
  ok: false;
  message: string;
  /** The fresh numbers, when they differ from what the shopper saw. */
  checkout?: CheckoutQuote;
};
export type PlaceOrderResult =
  { ok: true; redirectUrl: string; orderToken: string } | PlaceOrderFailure;

class CheckoutConflict extends Error {}

/** Stripe needs at least 30 minutes; the reservation outlives the session a little. */
const MIN_SESSION_MINUTES = 30;
const RESERVATION_GRACE_MINUTES = 10;

export async function placeOrder({
  data,
  lines,
  user,
  ctx,
  previousOrderToken,
}: {
  data: PlaceOrderData;
  lines: readonly CartLine[];
  user: CurrentUser | null;
  ctx: CurrencyContext;
  /** An unpaid order this browser started earlier (cookie); cancelled first. */
  previousOrderToken: string | null;
}): Promise<PlaceOrderResult> {
  // Housekeeping first, so stock held by abandoned checkouts is back on sale.
  if (previousOrderToken) await abandonUnpaidOrder(previousOrderToken);
  await releaseExpiredReservations(20);

  const shipping = data.shippingAddress;
  const checkout = await quoteCheckout({
    lines,
    ctx,
    email: data.email,
    userId: user?.id ?? null,
    destination: { country: shipping.country, region: shipping.region },
    shippingRateId: data.shippingRateId,
    discountCode: data.discountCode,
  });
  const { quote, cart } = checkout;

  if (cart.lines.length === 0) return { ok: false, message: "Your cart is empty." };
  if (!checkout.cartIsReady) {
    return {
      ok: false,
      message: "Some items in your cart changed. Please review your order.",
      checkout,
    };
  }
  if (quote.shipping.status !== "ok") {
    return { ok: false, message: "We can't ship to this address yet.", checkout };
  }
  if (quote.shipping.selected.id !== data.shippingRateId) {
    return { ok: false, message: "Shipping options changed. Please choose one again.", checkout };
  }
  if (data.discountCode && !quote.code.applied) {
    return { ok: false, message: quote.code.message ?? "That code can't be used.", checkout };
  }
  const method = checkout.paymentMethods.find((m) => m.method === data.paymentMethod);
  if (!method || method.unavailable) {
    return {
      ok: false,
      message: method?.unavailable ?? "That payment method isn't available.",
      checkout,
    };
  }
  if (quote.totalCents !== data.expectedTotalCents) {
    return {
      ok: false,
      message: "Your order total changed. Please check it before placing your order.",
      checkout,
    };
  }

  const settings = await getCheckoutSettings();
  const online = data.paymentMethod === "STRIPE" && quote.totalCents > 0;
  const now = new Date();
  const sessionMinutes = Math.max(MIN_SESSION_MINUTES, settings.checkoutReservationMinutes);
  const sessionExpiresAt = new Date(now.getTime() + sessionMinutes * 60_000);
  const accessToken = randomBytes(24).toString("base64url");

  let order: { id: string; number: number };
  try {
    order = await createOrder({
      data,
      checkout,
      user,
      ctx,
      accessToken,
      online,
      reservationExpiresAt: online
        ? new Date(sessionExpiresAt.getTime() + RESERVATION_GRACE_MINUTES * 60_000)
        : null,
    });
  } catch (error) {
    if (error instanceof CheckoutConflict) {
      const fresh = await quoteCheckout({
        lines,
        ctx,
        email: data.email,
        userId: user?.id ?? null,
        destination: { country: shipping.country, region: shipping.region },
        shippingRateId: data.shippingRateId,
        discountCode: data.discountCode,
      });
      return { ok: false, message: error.message, checkout: fresh };
    }
    throw error;
  }

  if (user && data.saveAddress) await saveAddressIfNew(user.id, shipping);
  if (user && data.marketingConsent) {
    await db.user.updateMany({
      where: { id: user.id, marketingConsent: false },
      data: { marketingConsent: true, marketingConsentAt: now },
    });
  }

  const siteUrl = env().NEXT_PUBLIC_SITE_URL;
  const orderUrl = new URL(`/order/${accessToken}`, siteUrl).toString();

  if (!online) {
    // Offline payment (or nothing to pay): the order is placed now.
    await db.$transaction((tx) => afterOrderConfirmed(tx, order.id));
    after(() => sendNewOrderEmails(order.id));
    return { ok: true, redirectUrl: `${orderUrl}?from=checkout`, orderToken: accessToken };
  }

  try {
    const provider = paymentProvider();
    const session = await provider.createCheckoutSession({
      orderId: order.id,
      orderNumber: order.number,
      currency: quote.currency,
      email: data.email,
      lineItems: cart.lines.map((line) => ({
        name: line.variantTitle ? `${line.title} – ${line.variantTitle}` : line.title,
        quantity: line.quantity,
        unitAmountCents: line.unitPriceCents,
        imageUrl: line.image ? new URL(line.image.url, siteUrl).toString() : null,
      })),
      taxCents: quote.pricesIncludeTax ? 0 : quote.taxCents,
      shipping: { name: quote.shipping.selected.name, amountCents: quote.shippingCents },
      discount:
        quote.discountCents > 0
          ? {
              name: quote.discounts
                .filter((d) => d.type !== "FREE_SHIPPING")
                .map((d) => d.code ?? d.title)
                .join(" + "),
              amountCents: quote.discountCents,
            }
          : null,
      expiresAt: sessionExpiresAt,
      successUrl: `${orderUrl}?from=checkout`,
      cancelUrl: new URL(`/checkout?cancelled=${accessToken}`, siteUrl).toString(),
    });
    await db.order.update({
      where: { id: order.id },
      data: { stripeCheckoutSessionId: session.id, paymentProvider: provider.id },
    });
    return { ok: true, redirectUrl: session.url, orderToken: accessToken };
  } catch (error) {
    console.error(`[checkout] could not start payment for order ${order.id}`, error);
    await releaseUnpaidOrder(
      order.id,
      "ORDER_CANCELLED",
      "The payment page couldn't be opened, so the order was cancelled and its items restocked.",
    );
    return {
      ok: false,
      message: "We couldn't open the payment page. Nothing was charged. Please try again.",
    };
  }
}

async function createOrder({
  data,
  checkout,
  user,
  ctx,
  accessToken,
  online,
  reservationExpiresAt,
}: {
  data: PlaceOrderData;
  checkout: CheckoutQuote;
  user: CurrentUser | null;
  ctx: CurrencyContext;
  accessToken: string;
  online: boolean;
  reservationExpiresAt: Date | null;
}): Promise<{ id: string; number: number }> {
  const { quote, cart } = checkout;
  if (quote.shipping.status !== "ok") throw new Error("unreachable: shipping checked by caller");
  const selectedShipping = quote.shipping.selected;

  const variants = await db.productVariant.findMany({
    where: { id: { in: cart.lines.map((l) => l.variantId) } },
    select: {
      id: true,
      sku: true,
      costCents: true,
      product: {
        select: { allowBackorder: true, categoryId: true, category: { select: { name: true } } },
      },
    },
  });
  const variantById = new Map(variants.map((v) => [v.id, v]));
  const quoteLineById = new Map(quote.lines.map((l) => [l.variantId, l]));
  const billing = data.billingSameAsShipping ? data.shippingAddress : data.billingAddress!;
  const now = new Date();

  // A fully discounted order has nothing to pay: it's paid the moment it's placed.
  const free = data.paymentMethod === "STRIPE" && !online;

  return db.$transaction(
    async (tx) => {
      const created = await tx.order.create({
        data: {
          status: free ? "PAID" : "PENDING",
          paymentStatus: online ? "UNPAID" : free ? "PAID" : "AWAITING",
          paymentMethod: data.paymentMethod,
          source: "STOREFRONT",
          userId: user?.id ?? null,
          email: data.email,
          phone: data.shippingAddress.phone,
          shippingAddress: data.shippingAddress,
          billingAddress: billing,
          currency: quote.currency,
          exchangeRate: new Prisma.Decimal(ctx.rate),
          pricesIncludeTax: quote.pricesIncludeTax,
          subtotalCents: quote.subtotalCents,
          discountCents: quote.discountCents,
          shippingCents: quote.shippingCents,
          taxCents: quote.taxCents,
          totalCents: quote.totalCents,
          baseTotalCents: quote.baseTotalCents,
          shippingMethodName: selectedShipping.name,
          shippingRateId: selectedShipping.id,
          customerNote: data.customerNote,
          accessToken,
          reservationExpiresAt,
          placedAt: now,
          ...(free ? { paidAt: now } : {}),
        },
        select: { id: true, number: true },
      });

      // Reserve stock. Lock rows in a fixed order so concurrent checkouts can't deadlock.
      const ordered = [...cart.lines].sort((a, b) => a.variantId.localeCompare(b.variantId));
      for (const line of ordered) {
        const variant = variantById.get(line.variantId);
        if (!variant) throw new CheckoutConflict(`${line.title} is no longer available.`);
        const rows = await tx.$queryRaw<{ stock: number }[]>`
          UPDATE "ProductVariant" SET stock = stock - ${line.quantity}
          WHERE id = ${line.variantId}
            AND (stock >= ${line.quantity} OR ${variant.product.allowBackorder})
          RETURNING stock`;
        if (!rows[0]) {
          throw new CheckoutConflict(
            `Sorry, ${line.title} just sold out (or there aren't enough left). Your cart has been updated.`,
          );
        }
        await tx.inventoryMovement.create({
          data: {
            variantId: line.variantId,
            delta: -line.quantity,
            stockAfter: rows[0].stock,
            reason: "ORDER_PLACED",
            orderId: created.id,
          },
        });
      }

      await tx.orderItem.createMany({
        data: cart.lines.map((line) => {
          const variant = variantById.get(line.variantId)!;
          const amounts = quoteLineById.get(line.variantId)!;
          return {
            orderId: created.id,
            variantId: line.variantId,
            productId: line.productId,
            categoryId: variant.product.categoryId,
            categoryName: variant.product.category?.name ?? null,
            productTitle: line.title,
            variantTitle: line.variantTitle,
            sku: variant.sku,
            imageUrl: line.image?.url ?? null,
            unitPriceCents: line.unitPriceCents,
            unitCostCents: variant.costCents,
            quantity: line.quantity,
            discountCents: amounts.discountCents,
            taxCents: amounts.taxCents,
            totalCents: amounts.totalCents,
          };
        }),
      });

      for (const applied of quote.discounts) {
        await tx.orderDiscount.create({
          data: {
            orderId: created.id,
            discountId: applied.discountId,
            code: applied.code,
            title: applied.title,
            type: applied.type,
            amountCents: applied.amountCents,
          },
        });
        // Count the use, unless the limit was reached since the quote.
        const counted = await tx.$executeRaw`
          UPDATE "Discount" SET "usageCount" = "usageCount" + 1
          WHERE id = ${applied.discountId}
            AND ("usageLimit" IS NULL OR "usageCount" < "usageLimit")`;
        if (counted === 0) {
          throw new CheckoutConflict(
            `${applied.code ?? applied.title} has just reached its usage limit.`,
          );
        }
        await tx.discountRedemption.create({
          data: {
            discountId: applied.discountId,
            orderId: created.id,
            email: data.email,
            userId: user?.id ?? null,
          },
        });
      }

      await tx.orderEvent.create({
        data: {
          orderId: created.id,
          type: "CREATED",
          message: online
            ? "Order created; waiting for online payment."
            : free
              ? "Order placed. Nothing to pay (fully discounted)."
              : "Order placed; payment will be collected offline.",
        },
      });
      return created;
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted, timeout: 15_000 },
  );
}

/**
 * Cancel an unpaid order started from this browser (they came back from the
 * payment page, or are checking out again). If it was paid after all, leave it.
 */
export async function abandonUnpaidOrder(accessToken: string): Promise<void> {
  const order = await db.order.findUnique({
    where: { accessToken },
    select: {
      id: true,
      status: true,
      paymentStatus: true,
      stripeCheckoutSessionId: true,
      paymentProvider: true,
    },
  });
  if (!order || order.status !== "PENDING" || order.paymentStatus !== "UNPAID") return;
  if (order.stripeCheckoutSessionId) {
    try {
      const state = await providerFor(order.paymentProvider).expireCheckoutSession(
        order.stripeCheckoutSessionId,
      );
      if (state === "completed") return;
    } catch (error) {
      // If we can't be sure the session is closed, keep the order: the
      // reservation timeout (or the expiry webhook) will release it.
      console.warn(`[checkout] could not expire session for order ${order.id}`, error);
      return;
    }
  }
  await releaseUnpaidOrder(
    order.id,
    "ORDER_CANCELLED",
    "The customer left the payment page, so the order was cancelled and its items restocked.",
  );
}

async function saveAddressIfNew(userId: string, address: CheckoutAddress) {
  const existing = await db.address.findFirst({
    where: {
      userId,
      line1: address.line1,
      postalCode: address.postalCode,
      country: address.country,
      lastName: address.lastName,
    },
    select: { id: true },
  });
  if (existing) return;
  const count = await db.address.count({ where: { userId } });
  await db.address.create({
    data: {
      ...address,
      userId,
      isDefaultShipping: count === 0,
      isDefaultBilling: count === 0,
    },
  });
}
