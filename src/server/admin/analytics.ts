import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { fillSeries, type RangeBounds } from "@/lib/analytics/range";
import { db } from "@/server/db";

/**
 * Dashboard numbers, all in the base currency. A sale is an order that was
 * paid (including ones later refunded); drafts, unpaid checkouts and offline
 * orders still awaiting payment don't count until the money arrives. Orders
 * are dated by when they were placed, in UTC days.
 */

const SOLD = Prisma.sql`o.status <> 'DRAFT' AND o."paymentStatus" IN ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED')`;
const PLACED = Prisma.sql`COALESCE(o."placedAt", o."createdAt")`;

function inRange(start: Date, end: Date) {
  return Prisma.sql`${PLACED} >= ${start} AND ${PLACED} < ${end}`;
}

export type SalesSummary = {
  orders: number;
  /** What customers paid (tax and shipping included). */
  grossCents: number;
  /** Refunded so far on the orders placed in the range. */
  refundedCents: number;
  /** Gross minus refunds. */
  netCents: number;
  /** Gross / orders. */
  averageOrderCents: number;
  visitors: number;
  /** Distinct customers who ordered in the range (account, or email for guests). */
  customers: number;
  /** Of those, how many ordered for the first time. */
  newCustomers: number;
  /** Refunds issued in the range, whenever the order was placed. */
  refundsIssued: number;
  refundsIssuedCents: number;
};

/** A customer is their account, or their email when they checked out as a guest. */
const WHO = Prisma.sql`COALESCE(o."userId", lower(o.email))`;

async function summary(start: Date, end: Date): Promise<SalesSummary> {
  const [[sales], [traffic], [mix], [refunds]] = await Promise.all([
    db.$queryRaw<{ orders: number; gross: number; refunded: number }[]>`
      SELECT COUNT(*)::int AS orders,
             COALESCE(SUM(o."baseTotalCents"), 0)::float8 AS gross,
             COALESCE(SUM(ROUND(o."refundedCents" / o."exchangeRate")), 0)::float8 AS refunded
      FROM "Order" o
      WHERE ${SOLD} AND ${inRange(start, end)}`,
    db.$queryRaw<{ visitors: number }[]>`
      SELECT COALESCE(SUM(visitors), 0)::int AS visitors
      FROM "DailyTraffic" WHERE date >= ${start}::date AND date < ${end}::date`,
    // New = their first paid order ever falls in the range.
    db.$queryRaw<{ customers: number; new: number }[]>`
      WITH buyers AS (
        SELECT DISTINCT ${WHO} AS who FROM "Order" o WHERE ${SOLD} AND ${inRange(start, end)}
      ), firsts AS (
        SELECT ${WHO} AS who, MIN(${PLACED}) AS first FROM "Order" o
        WHERE ${SOLD} AND ${WHO} IN (SELECT who FROM buyers)
        GROUP BY 1
      )
      SELECT COUNT(*)::int AS customers,
             COUNT(*) FILTER (WHERE first >= ${start})::int AS new
      FROM firsts`,
    db.$queryRaw<{ count: number; cents: number }[]>`
      SELECT COUNT(*)::int AS count,
             COALESCE(SUM(ROUND(r."amountCents" / o."exchangeRate")), 0)::float8 AS cents
      FROM "Refund" r JOIN "Order" o ON o.id = r."orderId"
      WHERE r.status = 'SUCCEEDED' AND r."createdAt" >= ${start} AND r."createdAt" < ${end}`,
  ]);
  const orders = sales?.orders ?? 0;
  const gross = sales?.gross ?? 0;
  const refunded = sales?.refunded ?? 0;
  return {
    orders,
    grossCents: gross,
    refundedCents: refunded,
    netCents: gross - refunded,
    averageOrderCents: orders ? Math.round(gross / orders) : 0,
    visitors: traffic?.visitors ?? 0,
    customers: mix?.customers ?? 0,
    newCustomers: mix?.new ?? 0,
    refundsIssued: refunds?.count ?? 0,
    refundsIssuedCents: refunds?.cents ?? 0,
  };
}

export async function salesOverview(bounds: RangeBounds) {
  const unit = Prisma.raw(`'${bounds.bucket}'`); // "hour" | "day" | "month"
  const [current, previous, sales, traffic] = await Promise.all([
    summary(bounds.start, bounds.end),
    summary(bounds.previousStart, bounds.previousEnd),
    db.$queryRaw<{ bucket: Date; orders: number; net: number }[]>`
      SELECT date_trunc(${unit}, ${PLACED}) AS bucket,
             COUNT(*)::int AS orders,
             SUM(o."baseTotalCents" - ROUND(o."refundedCents" / o."exchangeRate"))::float8 AS net
      FROM "Order" o
      WHERE ${SOLD} AND ${inRange(bounds.start, bounds.end)}
      GROUP BY 1`,
    db.$queryRaw<{ bucket: Date; visitors: number }[]>`
      SELECT date_trunc(${unit}, date::timestamp) AS bucket, SUM(visitors)::int AS visitors
      FROM "DailyTraffic"
      WHERE date >= ${bounds.start}::date AND date < ${bounds.end}::date
      GROUP BY 1`,
  ]);
  const net = fillSeries(bounds.buckets, sales, (r) => r.net);
  const orders = fillSeries(bounds.buckets, sales, (r) => r.orders);
  const visitors = fillSeries(bounds.buckets, traffic, (r) => r.visitors);
  return {
    current,
    previous,
    series: bounds.buckets.map((bucket, i) => ({
      bucket,
      netCents: net[i]!.value,
      orders: orders[i]!.value,
      visitors: visitors[i]!.value,
    })),
  };
}

const limitClause = (limit: number | null) =>
  limit === null ? Prisma.empty : Prisma.sql`LIMIT ${limit}`;

/** Best sellers in the range, by sales (units net of refunds). `null` = all. */
export async function topProducts(bounds: RangeBounds, limit: number | null = 5) {
  return db.$queryRaw<
    { productId: string | null; title: string; units: number; salesCents: number }[]
  >`
    SELECT i."productId",
           MAX(i."productTitle") AS title,
           SUM(i.quantity - i."refundedQuantity")::int AS units,
           SUM(ROUND(i."totalCents" / o."exchangeRate"
                     * (i.quantity - i."refundedQuantity") / NULLIF(i.quantity, 0)))::float8 AS "salesCents"
    FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId"
    WHERE ${SOLD} AND ${inRange(bounds.start, bounds.end)}
    GROUP BY i."productId", CASE WHEN i."productId" IS NULL THEN i."productTitle" END
    HAVING SUM(i.quantity - i."refundedQuantity") > 0
    ORDER BY "salesCents" DESC
    ${limitClause(limit)}`;
}

/** Item sales net of refunded units, in the base currency (tax included, like the order total). */
const ITEM_SALES = Prisma.sql`ROUND(i."totalCents" / o."exchangeRate"
  * (i.quantity - i."refundedQuantity") / NULLIF(i.quantity, 0))`;

/**
 * Sales by top-level category: a product in "Home › Kitchen" counts toward
 * "Home". Products without a category (or deleted since) are grouped as null.
 */
export async function salesByCategory(bounds: RangeBounds) {
  return db.$queryRaw<
    { categoryId: string | null; name: string | null; units: number; salesCents: number }[]
  >`
    WITH RECURSIVE roots AS (
      SELECT id, id AS root FROM "Category" WHERE "parentId" IS NULL
      UNION ALL
      SELECT c.id, r.root FROM "Category" c JOIN roots r ON c."parentId" = r.id
    )
    SELECT r.root AS "categoryId",
           MAX(c.name) AS name,
           SUM(i.quantity - i."refundedQuantity")::int AS units,
           COALESCE(SUM(${ITEM_SALES}), 0)::float8 AS "salesCents"
    FROM "OrderItem" i
    JOIN "Order" o ON o.id = i."orderId"
    LEFT JOIN "Product" p ON p.id = i."productId"
    LEFT JOIN roots r ON r.id = p."categoryId"
    LEFT JOIN "Category" c ON c.id = r.root
    WHERE ${SOLD} AND ${inRange(bounds.start, bounds.end)}
    GROUP BY r.root
    HAVING SUM(i.quantity - i."refundedQuantity") > 0
    ORDER BY "salesCents" DESC`;
}

/** Customers who spent the most in the range (net of refunds). `null` = all. */
export async function topCustomers(bounds: RangeBounds, limit: number | null = 5) {
  return db.$queryRaw<
    {
      userId: string | null;
      name: string | null;
      email: string;
      orders: number;
      spentCents: number;
    }[]
  >`
    SELECT MAX(o."userId") AS "userId",
           MAX(u.name) AS name,
           COALESCE(MAX(u.email), MIN(lower(o.email))) AS email,
           COUNT(*)::int AS orders,
           SUM(o."baseTotalCents" - ROUND(o."refundedCents" / o."exchangeRate"))::float8 AS "spentCents"
    FROM "Order" o LEFT JOIN "User" u ON u.id = o."userId"
    WHERE ${SOLD} AND ${inRange(bounds.start, bounds.end)}
    GROUP BY ${WHO}
    ORDER BY "spentCents" DESC, orders DESC
    ${limitClause(limit)}`;
}

/**
 * Gross profit on items whose cost is known: sales before tax, net of
 * refunded units, minus cost. `coverage` is the share of those sales that had
 * a cost, so the number isn't mistaken for the whole store's profit.
 */
export async function grossProfit(bounds: RangeBounds) {
  const [row] = await db.$queryRaw<{ sales: number; costed: number; cost: number }[]>`
    WITH lines AS (
      SELECT (i."totalCents" - i."taxCents") / o."exchangeRate"
               * (i.quantity - i."refundedQuantity") / NULLIF(i.quantity, 0) AS sales,
             i."unitCostCents" * (i.quantity - i."refundedQuantity") AS cost
      FROM "OrderItem" i JOIN "Order" o ON o.id = i."orderId"
      WHERE ${SOLD} AND ${inRange(bounds.start, bounds.end)}
    )
    SELECT COALESCE(SUM(sales), 0)::float8 AS sales,
           COALESCE(SUM(sales) FILTER (WHERE cost IS NOT NULL), 0)::float8 AS costed,
           COALESCE(SUM(cost), 0)::float8 AS cost
    FROM lines`;
  const sales = row?.sales ?? 0;
  const costed = row?.costed ?? 0;
  const cost = row?.cost ?? 0;
  return {
    profitCents: Math.round(costed - cost),
    marginOnCosted: costed > 0 ? (costed - cost) / costed : null,
    coverage: sales > 0 ? costed / sales : null,
  };
}

/** Things waiting for someone, for the dashboard's "to do" list. */
export async function attentionCounts() {
  const [toFulfil, awaitingPayment, pendingReviews] = await Promise.all([
    db.order.count({ where: { status: { in: ["PAID", "PROCESSING"] } } }),
    db.order.count({ where: { status: "PENDING", paymentStatus: "AWAITING" } }),
    db.review.count({ where: { status: "PENDING" } }),
  ]);
  return { toFulfil, awaitingPayment, pendingReviews };
}

export function recentOrders(limit = 6) {
  return db.order.findMany({
    where: { status: { notIn: ["DRAFT"] }, NOT: { status: "CANCELLED", paymentStatus: "UNPAID" } },
    orderBy: { createdAt: "desc" },
    take: limit,
    select: {
      number: true,
      email: true,
      status: true,
      paymentStatus: true,
      totalCents: true,
      currency: true,
      createdAt: true,
      customer: { select: { name: true } },
    },
  });
}

/** Daily rows for the CSV report. */
export async function dailySalesReport(start: Date, end: Date) {
  return db.$queryRaw<
    { day: Date; orders: number; gross: number; refunded: number; visitors: number }[]
  >`
    WITH days AS (
      SELECT generate_series(${start}::date, (${end}::date - 1), interval '1 day')::date AS day
    ), sales AS (
      SELECT ${PLACED}::date AS day, COUNT(*)::int AS orders,
             SUM(o."baseTotalCents")::float8 AS gross,
             SUM(ROUND(o."refundedCents" / o."exchangeRate"))::float8 AS refunded
      FROM "Order" o WHERE ${SOLD} AND ${inRange(start, end)} GROUP BY 1
    )
    SELECT d.day::timestamp AS day,
           COALESCE(s.orders, 0) AS orders,
           COALESCE(s.gross, 0) AS gross,
           COALESCE(s.refunded, 0) AS refunded,
           COALESCE(t.visitors, 0) AS visitors
    FROM days d
    LEFT JOIN sales s ON s.day = d.day
    LEFT JOIN "DailyTraffic" t ON t.date = d.day
    ORDER BY d.day`;
}
