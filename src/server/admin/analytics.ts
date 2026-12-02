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
  refundedCents: number;
  /** Gross minus refunds. */
  netCents: number;
  /** Gross / orders. */
  averageOrderCents: number;
  visitors: number;
};

async function summary(start: Date, end: Date): Promise<SalesSummary> {
  const [[sales], [traffic]] = await Promise.all([
    db.$queryRaw<{ orders: number; gross: number; refunded: number }[]>`
      SELECT COUNT(*)::int AS orders,
             COALESCE(SUM(o."baseTotalCents"), 0)::float8 AS gross,
             COALESCE(SUM(ROUND(o."refundedCents" / o."exchangeRate")), 0)::float8 AS refunded
      FROM "Order" o
      WHERE ${SOLD} AND ${inRange(start, end)}`,
    db.$queryRaw<{ visitors: number }[]>`
      SELECT COALESCE(SUM(visitors), 0)::int AS visitors
      FROM "DailyTraffic" WHERE date >= ${start}::date AND date < ${end}::date`,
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
  };
}

export async function salesOverview(bounds: RangeBounds) {
  const unit = Prisma.raw(bounds.bucket === "month" ? "'month'" : "'day'");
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

/** Best sellers in the range, by sales (units net of refunds). */
export async function topProducts(bounds: RangeBounds, limit = 5) {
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
    LIMIT ${limit}`;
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
