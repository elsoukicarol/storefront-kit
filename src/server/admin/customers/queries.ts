import "server-only";

import { Prisma } from "@/generated/prisma/client";
import { ADMIN_PAGE_SIZE, type TableParams } from "@/lib/admin/table-params";
import type { CustomerExportRow } from "@/lib/customers/csv";
import { db } from "@/server/db";

export const CUSTOMER_SORTS = ["name", "joined", "orders", "spent", "lastOrder"] as const;
export const CUSTOMER_FILTERS = {
  status: ["active", "disabled"],
  consent: ["yes", "no"],
  tag: "any",
} as const;
export type CustomerTableParams = TableParams<
  (typeof CUSTOMER_SORTS)[number],
  keyof typeof CUSTOMER_FILTERS
>;

/**
 * Per-customer order stats. Counts real orders only (no drafts, no checkouts
 * that were abandoned before payment); "spent" is what was paid, net of
 * refunds, in the base currency.
 */
const STATS = Prisma.sql`
  SELECT "userId",
         COUNT(*)::int AS "orderCount",
         COALESCE(SUM(CASE WHEN "paymentStatus" IN ('PAID', 'PARTIALLY_REFUNDED', 'REFUNDED')
                           THEN "baseTotalCents" - ROUND("refundedCents" / "exchangeRate")
                           ELSE 0 END), 0)::int AS "totalSpentCents",
         MAX(COALESCE("placedAt", "createdAt")) AS "lastOrderAt"
  FROM "Order"
  WHERE "userId" IS NOT NULL
    AND status <> 'DRAFT'
    AND NOT (status = 'CANCELLED' AND "paymentStatus" IN ('UNPAID', 'FAILED'))
  GROUP BY "userId"`;

type CustomerRow = {
  id: string;
  email: string;
  name: string | null;
  phone: string | null;
  isActive: boolean;
  marketingConsent: boolean;
  marketingConsentAt: Date | null;
  tags: string[];
  createdAt: Date;
  orderCount: number;
  totalSpentCents: number;
  lastOrderAt: Date | null;
};

function customerFilter(params: Pick<CustomerTableParams, "q" | "filters">): Prisma.Sql {
  const parts: Prisma.Sql[] = [Prisma.sql`u.role = 'CUSTOMER'`];
  const q = params.q.trim();
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;
    parts.push(
      Prisma.sql`(u.email ILIKE ${like} OR u.name ILIKE ${like} OR u.phone ILIKE ${like})`,
    );
  }
  if (params.filters.status)
    parts.push(Prisma.sql`u."isActive" = ${params.filters.status === "active"}`);
  if (params.filters.consent) {
    parts.push(Prisma.sql`u."marketingConsent" = ${params.filters.consent === "yes"}`);
  }
  if (params.filters.tag) parts.push(Prisma.sql`${params.filters.tag.toLowerCase()} = ANY(u.tags)`);
  return Prisma.join(parts, " AND ");
}

const ORDER_BY: Record<CustomerTableParams["sort"], Prisma.Sql> = {
  name: Prisma.sql`COALESCE(u.name, u.email)`,
  joined: Prisma.sql`u."createdAt"`,
  orders: Prisma.sql`COALESCE(s."orderCount", 0)`,
  spent: Prisma.sql`COALESCE(s."totalSpentCents", 0)`,
  lastOrder: Prisma.sql`s."lastOrderAt"`,
};

async function selectCustomers(
  where: Prisma.Sql,
  orderBy: Prisma.Sql,
  limit: number,
  offset: number,
): Promise<CustomerRow[]> {
  return db.$queryRaw<CustomerRow[]>`
    WITH stats AS (${STATS})
    SELECT u.id, u.email, u.name, u.phone, u."isActive", u."marketingConsent",
           u."marketingConsentAt", COALESCE(u.tags, ARRAY[]::text[]) AS tags, u."createdAt",
           COALESCE(s."orderCount", 0)::int AS "orderCount",
           COALESCE(s."totalSpentCents", 0)::int AS "totalSpentCents",
           s."lastOrderAt"
    FROM "User" u LEFT JOIN stats s ON s."userId" = u.id
    WHERE ${where}
    ORDER BY ${orderBy}, u.id
    LIMIT ${limit} OFFSET ${offset}`;
}

export async function listCustomers(params: CustomerTableParams) {
  const where = customerFilter(params);
  const dir = params.dir === "asc" ? Prisma.sql`ASC NULLS FIRST` : Prisma.sql`DESC NULLS LAST`;
  const [rows, [count]] = await Promise.all([
    selectCustomers(
      where,
      Prisma.sql`${ORDER_BY[params.sort]} ${dir}`,
      ADMIN_PAGE_SIZE,
      (params.page - 1) * ADMIN_PAGE_SIZE,
    ),
    db.$queryRaw<{ count: number }[]>`SELECT COUNT(*)::int AS count FROM "User" u WHERE ${where}`,
  ]);
  return { rows, total: count?.count ?? 0 };
}

export const MAX_EXPORT_ROWS = 50_000;

export async function exportCustomers(
  params: Pick<CustomerTableParams, "q" | "filters">,
): Promise<CustomerExportRow[]> {
  return selectCustomers(customerFilter(params), Prisma.sql`u."createdAt" ASC`, MAX_EXPORT_ROWS, 0);
}

export async function customerTags(): Promise<string[]> {
  const rows = await db.$queryRaw<{ tag: string }[]>`
    SELECT DISTINCT unnest(tags) AS tag FROM "User" WHERE role = 'CUSTOMER' ORDER BY tag LIMIT 200`;
  return rows.map((r) => r.tag);
}

export async function getCustomer(id: string) {
  const user = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      name: true,
      phone: true,
      role: true,
      isActive: true,
      emailVerified: true,
      marketingConsent: true,
      marketingConsentAt: true,
      tags: true,
      lastLoginAt: true,
      createdAt: true,
      addresses: { orderBy: [{ isDefaultShipping: "desc" }, { id: "asc" }] },
      notesAbout: {
        orderBy: { createdAt: "desc" },
        take: 100,
        select: {
          id: true,
          body: true,
          createdAt: true,
          author: { select: { name: true, email: true } },
        },
      },
      orders: {
        where: { status: { not: "DRAFT" } },
        orderBy: { createdAt: "desc" },
        take: 50,
        select: {
          id: true,
          number: true,
          status: true,
          paymentStatus: true,
          totalCents: true,
          currency: true,
          createdAt: true,
          _count: { select: { items: true } },
        },
      },
    },
  });
  if (!user) return null;
  const [stats] = await db.$queryRaw<
    { orderCount: number; totalSpentCents: number; lastOrderAt: Date | null }[]
  >`WITH stats AS (${STATS}) SELECT "orderCount", "totalSpentCents", "lastOrderAt" FROM stats WHERE "userId" = ${id}`;
  const subscriber = await db.newsletterSubscriber.findUnique({
    where: { email: user.email },
    select: { subscribedAt: true, unsubscribedAt: true },
  });
  return {
    ...user,
    stats: stats ?? { orderCount: 0, totalSpentCents: 0, lastOrderAt: null },
    subscriber,
  };
}
export type AdminCustomer = NonNullable<Awaited<ReturnType<typeof getCustomer>>>;

// ───────────────────────── Newsletter ─────────────────────────

export const SUBSCRIBER_SORTS = ["email", "subscribed"] as const;
export const SUBSCRIBER_FILTERS = { status: ["subscribed", "unsubscribed"] } as const;
export type SubscriberTableParams = TableParams<
  (typeof SUBSCRIBER_SORTS)[number],
  keyof typeof SUBSCRIBER_FILTERS
>;

function subscriberWhere(
  params: Pick<SubscriberTableParams, "q" | "filters">,
): Prisma.NewsletterSubscriberWhereInput {
  return {
    ...(params.q ? { email: { contains: params.q, mode: "insensitive" } } : {}),
    ...(params.filters.status === "unsubscribed"
      ? { unsubscribedAt: { not: null } }
      : params.filters.status === "subscribed"
        ? { unsubscribedAt: null }
        : {}),
  };
}

export async function listSubscribers(params: SubscriberTableParams) {
  const where = subscriberWhere(params);
  const [rows, total, active] = await Promise.all([
    db.newsletterSubscriber.findMany({
      where,
      orderBy: params.sort === "email" ? { email: params.dir } : { subscribedAt: params.dir },
      skip: (params.page - 1) * ADMIN_PAGE_SIZE,
      take: ADMIN_PAGE_SIZE,
      select: {
        id: true,
        email: true,
        source: true,
        subscribedAt: true,
        unsubscribedAt: true,
        userId: true,
      },
    }),
    db.newsletterSubscriber.count({ where }),
    db.newsletterSubscriber.count({ where: { unsubscribedAt: null } }),
  ]);
  return { rows, total, active };
}

/** Only people still subscribed: an export is for mailing. */
export async function exportSubscribers(q: string) {
  return db.newsletterSubscriber.findMany({
    where: { ...subscriberWhere({ q, filters: {} }), unsubscribedAt: null },
    orderBy: { subscribedAt: "asc" },
    take: MAX_EXPORT_ROWS,
    select: { email: true, source: true, subscribedAt: true },
  });
}
