import "server-only";

import { ADMIN_PAGE_SIZE, type TableParams } from "@/lib/admin/table-params";
import { db } from "@/server/db";

export const INVENTORY_SORTS = ["stock", "product", "sku"] as const;
export type InventorySort = (typeof INVENTORY_SORTS)[number];
export const INVENTORY_FILTERS = { level: ["low", "out", "in"] } as const;
export type InventoryParams = TableParams<InventorySort, keyof typeof INVENTORY_FILTERS>;

export type InventoryRow = {
  variantId: string;
  productId: string;
  productTitle: string;
  variantTitle: string;
  isDefault: boolean;
  sku: string | null;
  stock: number;
  lowStockThreshold: number;
  allowBackorder: boolean;
  imageUrl: string | null;
};

/**
 * Variant-level stock table. Comparing stock with each product's own
 * threshold needs SQL, so ids are selected in SQL and details loaded by Prisma.
 */
export async function listInventory(
  params: InventoryParams,
): Promise<{ rows: InventoryRow[]; total: number }> {
  const q = params.q ? `%${params.q.replace(/[\\%_]/g, (c) => `\\${c}`)}%` : null;
  const level = params.filters.level ?? null;
  const orderSql = {
    stock: `v.stock ${params.dir}, p.title ASC`,
    product: `p.title ${params.dir}, v.position ASC`,
    sku: `v.sku ${params.dir} NULLS LAST`,
  }[params.sort];

  const where = `
    WHERE ($1::text IS NULL OR p.title ILIKE $1 OR v.sku ILIKE $1 OR v.title ILIKE $1)
      AND p.status <> 'ARCHIVED'
      AND ($2::text IS NULL
        OR ($2 = 'out' AND v.stock <= 0)
        OR ($2 = 'low' AND v.stock > 0 AND v.stock <= p."lowStockThreshold")
        OR ($2 = 'in' AND v.stock > p."lowStockThreshold"))`;
  const from = `FROM "ProductVariant" v JOIN "Product" p ON p.id = v."productId"`;

  const [countRows, idRows] = await Promise.all([
    db.$queryRawUnsafe<{ count: bigint }[]>(`SELECT count(*) ${from} ${where}`, q, level),
    db.$queryRawUnsafe<{ id: string }[]>(
      `SELECT v.id ${from} ${where} ORDER BY ${orderSql}, v.id LIMIT ${ADMIN_PAGE_SIZE} OFFSET $3`,
      q,
      level,
      (params.page - 1) * ADMIN_PAGE_SIZE,
    ),
  ]);
  const ids = idRows.map((r) => r.id);
  const variants = await db.productVariant.findMany({
    where: { id: { in: ids } },
    select: {
      id: true,
      title: true,
      sku: true,
      stock: true,
      isDefault: true,
      image: { select: { media: { select: { url: true } } } },
      product: {
        select: {
          id: true,
          title: true,
          lowStockThreshold: true,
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
  const byId = new Map(variants.map((v) => [v.id, v]));
  return {
    total: Number(countRows[0]?.count ?? 0),
    rows: ids.flatMap((id) => {
      const v = byId.get(id);
      if (!v) return [];
      return [
        {
          variantId: v.id,
          productId: v.product.id,
          productTitle: v.product.title,
          variantTitle: v.title,
          isDefault: v.isDefault,
          sku: v.sku,
          stock: v.stock,
          lowStockThreshold: v.product.lowStockThreshold,
          allowBackorder: v.product.allowBackorder,
          imageUrl: v.image?.media.url ?? v.product.images[0]?.media.url ?? null,
        },
      ];
    }),
  };
}

export type MovementRow = {
  id: string;
  delta: number;
  stockAfter: number;
  reason: string;
  note: string | null;
  orderId: string | null;
  orderNumber: number | null;
  actor: string | null;
  createdAt: Date;
};

export async function getVariantHistory(variantId: string, take = 100) {
  const variant = await db.productVariant.findUnique({
    where: { id: variantId },
    select: {
      id: true,
      title: true,
      sku: true,
      stock: true,
      isDefault: true,
      product: { select: { id: true, title: true, lowStockThreshold: true, allowBackorder: true } },
    },
  });
  if (!variant) return null;
  const movements = await db.inventoryMovement.findMany({
    where: { variantId },
    orderBy: { createdAt: "desc" },
    take,
  });
  const actorIds = [
    ...new Set(movements.map((m) => m.actorId).filter((id): id is string => Boolean(id))),
  ];
  const orderIds = [
    ...new Set(movements.map((m) => m.orderId).filter((id): id is string => Boolean(id))),
  ];
  const [actors, orders] = await Promise.all([
    db.user.findMany({
      where: { id: { in: actorIds } },
      select: { id: true, email: true, name: true },
    }),
    db.order.findMany({ where: { id: { in: orderIds } }, select: { id: true, number: true } }),
  ]);
  const actorById = new Map(actors.map((a) => [a.id, a.name ?? a.email]));
  const orderById = new Map(orders.map((o) => [o.id, o.number]));
  const rows: MovementRow[] = movements.map((m) => ({
    id: m.id,
    delta: m.delta,
    stockAfter: m.stockAfter,
    reason: m.reason,
    note: m.note,
    orderId: m.orderId,
    orderNumber: m.orderId ? (orderById.get(m.orderId) ?? null) : null,
    actor: m.actorId ? (actorById.get(m.actorId) ?? "Former staff member") : null,
    createdAt: m.createdAt,
  }));
  return { variant, movements: rows };
}

export async function inventorySummary() {
  const [row] = await db.$queryRaw<{ out: bigint; low: bigint }[]>`
    SELECT
      count(*) FILTER (WHERE v.stock <= 0) AS out,
      count(*) FILTER (WHERE v.stock > 0 AND v.stock <= p."lowStockThreshold") AS low
    FROM "ProductVariant" v JOIN "Product" p ON p.id = v."productId"
    WHERE p.status <> 'ARCHIVED'`;
  return { out: Number(row?.out ?? 0), low: Number(row?.low ?? 0) };
}
