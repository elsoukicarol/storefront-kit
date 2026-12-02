import "server-only";

import { orderAddressSchema, type OrderAddress } from "@/lib/account/schemas";
import type { OrderDetailsData } from "@/lib/orders/details";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/server/db";

/** Everything <OrderDetails> shows. Spread into a larger select where needed. */
export const orderDetailsSelect = {
  currency: true,
  paymentMethod: true,
  pricesIncludeTax: true,
  subtotalCents: true,
  discountCents: true,
  shippingCents: true,
  taxCents: true,
  totalCents: true,
  shippingMethodName: true,
  shippingAddress: true,
  billingAddress: true,
  items: {
    orderBy: { id: "asc" },
    select: {
      id: true,
      variantId: true,
      productTitle: true,
      variantTitle: true,
      imageUrl: true,
      unitPriceCents: true,
      quantity: true,
      refundedQuantity: true,
      variant: { select: { product: { select: { slug: true, status: true } } } },
    },
  },
  refunds: {
    where: { status: "SUCCEEDED" },
    orderBy: { createdAt: "asc" },
    select: { id: true, amountCents: true, createdAt: true },
  },
  discounts: { select: { code: true, title: true, type: true, amountCents: true } },
} satisfies Prisma.OrderSelect;

type OrderDetailsRow = Prisma.OrderGetPayload<{ select: typeof orderDetailsSelect }>;

export function parseOrderAddress(value: unknown): OrderAddress | null {
  const parsed = orderAddressSchema.safeParse(value);
  return parsed.success ? parsed.data : null;
}

export function toOrderDetails(order: OrderDetailsRow): OrderDetailsData {
  return {
    currency: order.currency,
    paymentMethod: order.paymentMethod,
    pricesIncludeTax: order.pricesIncludeTax,
    subtotalCents: order.subtotalCents,
    discountCents: order.discountCents,
    shippingCents: order.shippingCents,
    taxCents: order.taxCents,
    totalCents: order.totalCents,
    shippingMethodName: order.shippingMethodName,
    shippingAddress: parseOrderAddress(order.shippingAddress),
    billingAddress: parseOrderAddress(order.billingAddress),
    items: order.items.map((item) => {
      const product = item.variant?.product;
      return {
        id: item.id,
        productTitle: item.productTitle,
        variantTitle: item.variantTitle,
        imageUrl: item.imageUrl,
        quantity: item.quantity,
        unitPriceCents: item.unitPriceCents,
        totalCents: item.unitPriceCents * item.quantity,
        refundedQuantity: item.refundedQuantity,
        href: product?.status === "ACTIVE" ? `/products/${product.slug}` : null,
      };
    }),
    discounts: order.discounts,
    refunds: order.refunds,
  };
}

/**
 * An order by its unguessable access token: the confirmation page and the
 * "View your order" link in emails, which work without an account.
 */
export async function getOrderByToken(token: string) {
  if (token.length < 20 || token.length > 100) return null;
  const order = await db.order.findUnique({
    where: { accessToken: token },
    select: {
      ...orderDetailsSelect,
      id: true,
      number: true,
      status: true,
      paymentStatus: true,
      email: true,
      userId: true,
      paymentProvider: true,
      placedAt: true,
      createdAt: true,
      source: true,
      paymentLinkUrl: true,
      reservationExpiresAt: true,
      shipments: {
        orderBy: { shippedAt: "asc" },
        select: {
          id: true,
          carrier: true,
          trackingNumber: true,
          trackingUrl: true,
          shippedAt: true,
        },
      },
    },
  });
  if (!order || order.status === "DRAFT") return null;
  return order;
}

export async function getOrderNumberPrefix(): Promise<string> {
  const settings = await db.storeSettings.findUnique({
    where: { id: 1 },
    select: { orderNumberPrefix: true },
  });
  return settings?.orderNumberPrefix ?? "#";
}

export async function getPaymentInstructions(
  method: "CASH_ON_DELIVERY" | "BANK_TRANSFER",
): Promise<string | null> {
  const row = await db.paymentMethodSetting.findUnique({
    where: { method },
    select: { instructions: true },
  });
  return row?.instructions ?? null;
}
