import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import type { CurrentUser } from "@/server/auth/session";
import { visibleProductWhere } from "@/server/catalog/where";
import { db } from "@/server/db";
import { orderDetailsSelect, toOrderDetails } from "@/server/orders/queries";

/**
 * Queries for the signed-in customer's own data. Every function takes the
 * `CurrentUser` from `getCurrentUser()` (not a bare id), so callers can't fetch
 * someone else's data by passing a different id.
 */

/** A customer's orders: placed while signed in, or as a guest with their (verified) email. */
function ownOrdersWhere(user: CurrentUser) {
  return {
    status: { not: "DRAFT" as const },
    OR: [{ userId: user.id }, ...(user.emailVerified ? [{ userId: null, email: user.email }] : [])],
  };
}

export async function getProfile(user: CurrentUser) {
  return db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: { name: true, email: true, phone: true, marketingConsent: true, createdAt: true },
  });
}

export async function getAddresses(user: CurrentUser) {
  return db.address.findMany({
    where: { userId: user.id },
    orderBy: [{ isDefaultShipping: "desc" }, { isDefaultBilling: "desc" }, { id: "asc" }],
  });
}

export const ORDERS_PAGE_SIZE = 10;

export async function getOrders(user: CurrentUser, page: number) {
  const where = ownOrdersWhere(user);
  const [total, orders] = await Promise.all([
    db.order.count({ where }),
    db.order.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * ORDERS_PAGE_SIZE,
      take: ORDERS_PAGE_SIZE,
      select: {
        id: true,
        number: true,
        status: true,
        paymentStatus: true,
        currency: true,
        totalCents: true,
        createdAt: true,
        placedAt: true,
        items: {
          select: { productTitle: true, imageUrl: true, quantity: true },
          orderBy: { id: "asc" },
          take: 4,
        },
        _count: { select: { items: true } },
      },
    }),
  ]);
  return { total, orders, pageCount: Math.max(1, Math.ceil(total / ORDERS_PAGE_SIZE)) };
}

export async function getOrderCount(user: CurrentUser) {
  return db.order.count({ where: ownOrdersWhere(user) });
}

export async function getOrder(user: CurrentUser, number: number) {
  const order = await db.order.findFirst({
    where: { number, ...ownOrdersWhere(user) },
    select: {
      ...orderDetailsSelect,
      id: true,
      number: true,
      status: true,
      paymentStatus: true,
      createdAt: true,
      placedAt: true,
      paidAt: true,
      shippedAt: true,
      deliveredAt: true,
      cancelledAt: true,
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
  if (!order) return null;
  return { ...order, details: toOrderDetails(order) };
}

export type AccountOrder = NonNullable<Awaited<ReturnType<typeof getOrder>>>;

// ───────────────────────── Wishlist ─────────────────────────

export async function getWishlistProductIds(user: CurrentUser): Promise<string[]> {
  return wishlistIds(user.id);
}

async function wishlistIds(userId: string): Promise<string[]> {
  "use cache";
  cacheTag(`wishlist:${userId}`);
  cacheLife("hours");
  const rows = await db.wishlistItem.findMany({ where: { userId }, select: { productId: true } });
  return rows.map((r) => r.productId);
}

/** Wishlisted products that are still on sale, newest first. */
export async function getWishlistProducts(user: CurrentUser) {
  const rows = await db.wishlistItem.findMany({
    where: { userId: user.id, product: visibleProductWhere(new Date()) },
    orderBy: { createdAt: "desc" },
    select: { productId: true },
  });
  return rows.map((r) => r.productId);
}
