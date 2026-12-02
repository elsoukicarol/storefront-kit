import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { diffFields } from "@/lib/audit/diff";
import { ADMIN_PAGE_SIZE, type TableParams } from "@/lib/admin/table-params";
import {
  DISCOUNT_STATUSES,
  type DiscountStatus,
  type ValidDiscountInput,
} from "@/lib/marketing/discounts";
import { UserFacingError } from "@/server/admin/action";
import { audit } from "@/server/audit/log";
import type { CurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";

export const DISCOUNT_SORTS = ["title", "created", "used", "ends"] as const;
export const DISCOUNT_FILTERS = {
  status: DISCOUNT_STATUSES,
  method: ["CODE", "AUTOMATIC"],
} as const;
export type DiscountTableParams = TableParams<
  (typeof DISCOUNT_SORTS)[number],
  keyof typeof DISCOUNT_FILTERS
>;

/** The same rules as `discountStatus()`, as a query. */
function statusWhere(status: DiscountStatus, now: Date): Prisma.DiscountWhereInput {
  const notExpired: Prisma.DiscountWhereInput = { OR: [{ endsAt: null }, { endsAt: { gt: now } }] };
  const notUsedUp: Prisma.DiscountWhereInput = {
    OR: [{ usageLimit: null }, { usageCount: { lt: db.discount.fields.usageLimit } }],
  };
  switch (status) {
    case "off":
      return { isActive: false };
    case "expired":
      return { isActive: true, endsAt: { lte: now } };
    case "used-up":
      return {
        isActive: true,
        AND: [notExpired],
        usageLimit: { not: null },
        usageCount: { gte: db.discount.fields.usageLimit },
      };
    case "scheduled":
      return { isActive: true, startsAt: { gt: now }, AND: [notExpired, notUsedUp] };
    case "active":
      return { isActive: true, startsAt: { lte: now }, AND: [notExpired, notUsedUp] };
  }
}

function discountWhere(params: DiscountTableParams, now: Date): Prisma.DiscountWhereInput {
  const and: Prisma.DiscountWhereInput[] = [];
  const q = params.q.trim();
  if (q) {
    and.push({
      OR: [
        { title: { contains: q, mode: "insensitive" } },
        { code: { contains: q, mode: "insensitive" } },
      ],
    });
  }
  if (params.filters.method) and.push({ method: params.filters.method as "CODE" | "AUTOMATIC" });
  if (params.filters.status) and.push(statusWhere(params.filters.status as DiscountStatus, now));
  return { AND: and };
}

/**
 * Orders that really happened (not drafts, not checkouts abandoned before
 * payment), and what the discount took off them, in the base currency.
 */
async function discountSales(ids: string[]) {
  if (ids.length === 0) return new Map<string, { orders: number; discountedCents: number }>();
  const rows = await db.$queryRaw<{ discountId: string; orders: number; discounted: number }[]>`
    SELECT d."discountId",
           COUNT(DISTINCT o.id)::int AS orders,
           COALESCE(SUM(ROUND(d."amountCents" / o."exchangeRate")), 0)::int AS discounted
    FROM "OrderDiscount" d JOIN "Order" o ON o.id = d."orderId"
    WHERE d."discountId" IN (${Prisma.join(ids)})
      AND o.status <> 'DRAFT'
      AND NOT (o.status = 'CANCELLED' AND o."paymentStatus" IN ('UNPAID', 'FAILED'))
    GROUP BY d."discountId"`;
  return new Map(
    rows.map((r) => [r.discountId, { orders: r.orders, discountedCents: r.discounted }]),
  );
}

export async function listDiscounts(params: DiscountTableParams) {
  const now = new Date();
  const where = discountWhere(params, now);
  const orderBy: Prisma.DiscountOrderByWithRelationInput[] =
    params.sort === "title"
      ? [{ title: params.dir }]
      : params.sort === "used"
        ? [{ usageCount: params.dir }]
        : params.sort === "ends"
          ? [{ endsAt: { sort: params.dir, nulls: "last" } }]
          : [{ createdAt: params.dir }];
  const [rows, total] = await Promise.all([
    db.discount.findMany({
      where,
      orderBy: [...orderBy, { id: "asc" }],
      skip: (params.page - 1) * ADMIN_PAGE_SIZE,
      take: ADMIN_PAGE_SIZE,
      include: { _count: { select: { products: true, collections: true } } },
    }),
    db.discount.count({ where }),
  ]);
  const sales = await discountSales(rows.map((r) => r.id));
  return {
    total,
    now,
    rows: rows.map((r) => ({ ...r, sales: sales.get(r.id) ?? { orders: 0, discountedCents: 0 } })),
  };
}

export async function getDiscount(id: string) {
  const discount = await db.discount.findUnique({
    where: { id },
    include: {
      products: { select: { product: { select: { id: true, title: true, status: true } } } },
      collections: { select: { collection: { select: { id: true, title: true } } } },
    },
  });
  if (!discount) return null;
  const [sales, recent] = await Promise.all([
    discountSales([id]),
    db.orderDiscount.findMany({
      where: { discountId: id, order: { status: { not: "DRAFT" } } },
      orderBy: { order: { createdAt: "desc" } },
      take: 10,
      select: {
        amountCents: true,
        order: {
          select: {
            number: true,
            email: true,
            currency: true,
            totalCents: true,
            status: true,
            createdAt: true,
          },
        },
      },
    }),
  ]);
  return {
    ...discount,
    sales: sales.get(id) ?? { orders: 0, discountedCents: 0 },
    recent,
  };
}
export type AdminDiscount = NonNullable<Awaited<ReturnType<typeof getDiscount>>>;

/** Collections for the target picker (stores have tens, not thousands). */
export function discountCollectionOptions() {
  return db.collection.findMany({
    orderBy: { title: "asc" },
    take: 500,
    select: { id: true, title: true },
  });
}

/** Product picker: by title or SKU. */
export async function searchDiscountProducts(q: string) {
  const text = q.trim();
  if (text.length < 2) return [];
  return db.product.findMany({
    where: {
      status: { not: "ARCHIVED" },
      OR: [
        { title: { contains: text, mode: "insensitive" } },
        { variants: { some: { sku: { contains: text, mode: "insensitive" } } } },
      ],
    },
    orderBy: { title: "asc" },
    take: 20,
    select: { id: true, title: true, status: true },
  });
}

// ───────────────────────── Changes ─────────────────────────

const AUDITED = [
  "title",
  "method",
  "code",
  "type",
  "value",
  "target",
  "minSubtotalCents",
  "usageLimit",
  "perCustomerLimit",
  "buyQuantity",
  "getQuantity",
  "getDiscountBps",
  "combinesWithOthers",
  "startsAt",
  "endsAt",
  "isActive",
] as const;

export async function saveDiscount(input: ValidDiscountInput, actor: CurrentUser) {
  if (input.code) {
    const clash = await db.discount.findFirst({
      where: { code: input.code, ...(input.id ? { id: { not: input.id } } : {}) },
      select: { title: true },
    });
    if (clash) {
      throw new UserFacingError("That code is taken.", {
        code: `“${clash.title}” already uses this code.`,
      });
    }
  }
  const [products, collections] = await Promise.all([
    input.productIds.length
      ? db.product.count({ where: { id: { in: input.productIds } } })
      : Promise.resolve(0),
    input.collectionIds.length
      ? db.collection.count({ where: { id: { in: input.collectionIds } } })
      : Promise.resolve(0),
  ]);
  if (products !== input.productIds.length || collections !== input.collectionIds.length) {
    throw new UserFacingError(
      "Some chosen products or collections no longer exist. Reload and try again.",
    );
  }

  const data = {
    title: input.title,
    method: input.method,
    code: input.code,
    type: input.type,
    value: input.value,
    target: input.target,
    minSubtotalCents: input.minSubtotalCents,
    usageLimit: input.usageLimit,
    perCustomerLimit: input.perCustomerLimit,
    buyQuantity: input.buyQuantity,
    getQuantity: input.getQuantity,
    getDiscountBps: input.getDiscountBps,
    combinesWithOthers: input.combinesWithOthers,
    startsAt: input.startsAt,
    endsAt: input.endsAt,
    isActive: input.isActive,
  };

  try {
    return await db.$transaction(async (tx) => {
      const before = input.id
        ? await tx.discount.findUnique({
            where: { id: input.id },
            include: { products: true, collections: true },
          })
        : null;
      if (input.id && !before) throw new UserFacingError("That discount no longer exists.");

      const saved = before
        ? await tx.discount.update({ where: { id: before.id }, data })
        : await tx.discount.create({ data });
      await tx.discountProduct.deleteMany({ where: { discountId: saved.id } });
      await tx.discountCollection.deleteMany({ where: { discountId: saved.id } });
      if (input.productIds.length) {
        await tx.discountProduct.createMany({
          data: input.productIds.map((productId) => ({ discountId: saved.id, productId })),
        });
      }
      if (input.collectionIds.length) {
        await tx.discountCollection.createMany({
          data: input.collectionIds.map((collectionId) => ({
            discountId: saved.id,
            collectionId,
          })),
        });
      }

      const diff = before
        ? diffFields(
            {
              ...before,
              products: before.products.map((p) => p.productId).sort(),
              collections: before.collections.map((c) => c.collectionId).sort(),
            },
            {
              ...data,
              products: [...input.productIds].sort(),
              collections: [...input.collectionIds].sort(),
            },
            [...AUDITED, "products", "collections"],
          )
        : null;
      const label = input.code ? `${input.title} (${input.code})` : input.title;
      await audit(
        actor,
        {
          action: before ? "discount.update" : "discount.create",
          entityType: "discount",
          entityId: saved.id,
          summary: before
            ? `Updated discount ${label}${diff ? ` (${Object.keys(diff).join(", ")})` : ""}`
            : `Created discount ${label}`,
          diff,
        },
        tx,
      );
      return saved.id;
    });
  } catch (error) {
    // Two admins saving the same code at once: the unique index decides.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new UserFacingError("That code is taken.", {
        code: "Another discount uses this code.",
      });
    }
    throw error;
  }
}

export async function setDiscountActive(id: string, isActive: boolean, actor: CurrentUser) {
  await db.$transaction(async (tx) => {
    const before = await tx.discount.findUnique({
      where: { id },
      select: { title: true, code: true, isActive: true },
    });
    if (!before) throw new UserFacingError("That discount no longer exists.");
    if (before.isActive === isActive) return;
    await tx.discount.update({ where: { id }, data: { isActive } });
    await audit(
      actor,
      {
        action: isActive ? "discount.enable" : "discount.disable",
        entityType: "discount",
        entityId: id,
        summary: `${isActive ? "Turned on" : "Turned off"} discount ${before.code ?? before.title}`,
        diff: { isActive: [before.isActive, isActive] },
      },
      tx,
    );
  });
}

/**
 * Orders keep their discount snapshot (OrderDiscount.discountId is set to
 * null), so deleting is safe; usage history for limits goes with it.
 */
export async function deleteDiscount(id: string, actor: CurrentUser) {
  await db.$transaction(async (tx) => {
    const before = await tx.discount.findUnique({
      where: { id },
      select: { title: true, code: true },
    });
    if (!before) return;
    await tx.discount.delete({ where: { id } });
    await audit(
      actor,
      {
        action: "discount.delete",
        entityType: "discount",
        entityId: id,
        summary: `Deleted discount ${before.code ? `${before.title} (${before.code})` : before.title}`,
      },
      tx,
    );
  });
}
