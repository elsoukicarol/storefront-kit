import type { PrismaClient } from "../../src/generated/prisma/client";
import type { Random } from "./random";

/**
 * Demo visitor counts for the dashboard's conversion rate: roughly 2–3% of
 * visitors order, with quieter weekends and some noise.
 */
export async function seedTraffic(db: PrismaClient, rnd: Random, days = 120) {
  const orders = await db.$queryRaw<{ day: Date; n: number }[]>`
    SELECT COALESCE("placedAt", "createdAt")::date::timestamp AS day, COUNT(*)::int AS n
    FROM "Order" WHERE status <> 'DRAFT' GROUP BY 1`;
  const byDay = new Map(orders.map((o) => [o.day.toISOString().slice(0, 10), o.n]));
  const today = new Date();
  const rows = Array.from({ length: days }, (_, i) => {
    const date = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i),
    );
    const key = date.toISOString().slice(0, 10);
    const weekend = date.getUTCDay() === 0 || date.getUTCDay() === 6;
    const base = rnd.int(60, 140) * (weekend ? 0.8 : 1);
    const fromOrders = (byDay.get(key) ?? 0) * rnd.int(30, 50);
    return { date, visitors: Math.round(base + fromOrders) };
  });
  await db.dailyTraffic.createMany({ data: rows, skipDuplicates: true });
  return rows.length;
}
