import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import type { TableParams } from "@/lib/admin/table-params";
import { ADMIN_PAGE_SIZE } from "@/lib/admin/table-params";
import {
  dayRange,
  parseOrderQuery,
  totalRange,
  type ORDER_SORTS,
  type OrderFilterName,
} from "@/lib/orders/admin-filters";
import { db } from "@/server/db";
import { parseOrderAddress } from "@/server/orders/queries";

export type OrderTableParams = TableParams<(typeof ORDER_SORTS)[number], OrderFilterName>;

export function orderWhere(
  params: OrderTableParams,
  ctx: { prefix: string; currency: string },
): Prisma.OrderWhereInput {
  const { filters } = params;
  const and: Prisma.OrderWhereInput[] = [];

  if (filters.status === "open") and.push({ status: { in: ["PAID", "PROCESSING"] } });
  else if (filters.status)
    and.push({ status: filters.status as Prisma.EnumOrderStatusFilter["equals"] });
  // Drafts live under their own filter; they aren't orders yet.
  else and.push({ status: { not: "DRAFT" } });

  if (filters.payment) {
    and.push({ paymentStatus: filters.payment as Prisma.EnumPaymentStatusFilter["equals"] });
  }
  const created = dayRange(filters.from, filters.to);
  if (created.gte || created.lt) and.push({ createdAt: created });
  const total = totalRange(filters.min, filters.max, ctx.currency);
  if (total.gte !== undefined || total.lte !== undefined) and.push({ baseTotalCents: total });
  if (filters.customer) and.push({ userId: filters.customer });

  const query = parseOrderQuery(params.q, ctx.prefix);
  if (query.number !== null) and.push({ number: query.number });
  else if (query.email) {
    and.push({
      OR: [
        { email: { contains: query.email, mode: "insensitive" } },
        { customer: { name: { contains: params.q.trim(), mode: "insensitive" } } },
      ],
    });
  }
  return { AND: and };
}

export async function listOrders(
  params: OrderTableParams,
  ctx: { prefix: string; currency: string },
) {
  const where = orderWhere(params, ctx);
  const orderBy: Prisma.OrderOrderByWithRelationInput =
    params.sort === "total"
      ? { baseTotalCents: params.dir }
      : params.sort === "number"
        ? { number: params.dir }
        : { createdAt: params.dir };
  const [rows, total] = await Promise.all([
    db.order.findMany({
      where,
      orderBy: [orderBy, { number: "desc" }],
      skip: (params.page - 1) * ADMIN_PAGE_SIZE,
      take: ADMIN_PAGE_SIZE,
      select: {
        id: true,
        number: true,
        status: true,
        paymentStatus: true,
        paymentMethod: true,
        email: true,
        totalCents: true,
        currency: true,
        createdAt: true,
        source: true,
        shippingAddress: true,
        customer: { select: { name: true } },
        _count: { select: { items: true } },
      },
    }),
    db.order.count({ where }),
  ]);
  return {
    total,
    rows: rows.map((r) => {
      const address = parseOrderAddress(r.shippingAddress);
      return {
        ...r,
        customerName:
          r.customer?.name ?? (address ? `${address.firstName} ${address.lastName}` : null),
      };
    }),
  };
}

/** Counts for the list header and the "needs attention" chips. */
export async function orderCounts() {
  const [toFulfil, awaitingPayment, drafts] = await Promise.all([
    db.order.count({ where: { status: { in: ["PAID", "PROCESSING"] } } }),
    db.order.count({
      where: { status: "PENDING", paymentStatus: "AWAITING" },
    }),
    db.order.count({ where: { status: "DRAFT" } }),
  ]);
  return { toFulfil, awaitingPayment, drafts };
}

/** Everything the admin order page shows. */
export async function getAdminOrder(number: number) {
  const order = await db.order.findUnique({
    where: { number },
    include: {
      items: {
        orderBy: { id: "asc" },
        include: {
          variant: {
            select: { id: true, stock: true, product: { select: { id: true, title: true } } },
          },
        },
      },
      discounts: { select: { code: true, title: true, type: true, amountCents: true } },
      shipments: { orderBy: { shippedAt: "asc" } },
      refunds: {
        orderBy: { createdAt: "asc" },
        include: { items: { select: { orderItemId: true, quantity: true } } },
      },
      events: { orderBy: { createdAt: "desc" }, take: 200 },
      customer: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          isActive: true,
          tags: true,
          _count: { select: { orders: { where: { status: { not: "DRAFT" } } } } },
        },
      },
    },
  });
  if (!order) return null;
  const actorIds = [
    ...new Set(
      [...order.events.map((e) => e.actorId), ...order.refunds.map((r) => r.createdById)].filter(
        (id): id is string => !!id,
      ),
    ),
  ];
  const actors = actorIds.length
    ? await db.user.findMany({
        where: { id: { in: actorIds } },
        select: { id: true, name: true, email: true },
      })
    : [];
  const actorName = new Map(actors.map((a) => [a.id, a.name ?? a.email]));
  return {
    ...order,
    shippingAddress: parseOrderAddress(order.shippingAddress),
    billingAddress: parseOrderAddress(order.billingAddress),
    events: order.events.map((e) => ({
      ...e,
      actor: e.actorId ? (actorName.get(e.actorId) ?? "Deleted user") : null,
    })),
  };
}
export type AdminOrder = NonNullable<Awaited<ReturnType<typeof getAdminOrder>>>;

/** Customer picker for draft orders. */
export async function searchCustomers(q: string) {
  const text = q.trim();
  if (text.length < 2) return [];
  return db.user.findMany({
    where: {
      role: "CUSTOMER",
      OR: [
        { email: { contains: text, mode: "insensitive" } },
        { name: { contains: text, mode: "insensitive" } },
      ],
    },
    orderBy: { createdAt: "desc" },
    take: 8,
    select: {
      id: true,
      name: true,
      email: true,
      phone: true,
      addresses: {
        orderBy: [{ isDefaultShipping: "desc" }],
        take: 1,
        select: {
          firstName: true,
          lastName: true,
          company: true,
          line1: true,
          line2: true,
          city: true,
          region: true,
          postalCode: true,
          country: true,
          phone: true,
        },
      },
    },
  });
}

/** Variant picker for draft orders: by product title or SKU. */
export async function searchVariants(q: string) {
  const text = q.trim();
  if (text.length < 2) return [];
  const variants = await db.productVariant.findMany({
    where: {
      product: { status: { not: "ARCHIVED" } },
      OR: [
        { sku: { contains: text, mode: "insensitive" } },
        { product: { title: { contains: text, mode: "insensitive" } } },
      ],
    },
    orderBy: [{ product: { title: "asc" } }, { position: "asc" }],
    take: 20,
    select: {
      id: true,
      title: true,
      isDefault: true,
      sku: true,
      priceCents: true,
      stock: true,
      product: {
        select: {
          title: true,
          allowBackorder: true,
          images: {
            orderBy: { position: "asc" },
            take: 1,
            select: { media: { select: { url: true } } },
          },
        },
      },
    },
  });
  return variants.map((v) => ({
    id: v.id,
    title: v.product.title,
    variantTitle: v.isDefault ? null : v.title,
    sku: v.sku,
    priceCents: v.priceCents,
    stock: v.stock,
    allowBackorder: v.product.allowBackorder,
    imageUrl: v.product.images[0]?.media.url ?? null,
  }));
}
export type VariantSearchResult = Awaited<ReturnType<typeof searchVariants>>[number];
