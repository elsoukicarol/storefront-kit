import "server-only";

import { z } from "zod";

import type { Prisma } from "@/generated/prisma/client";
import { ADMIN_PAGE_SIZE, type TableParams } from "@/lib/admin/table-params";
import { audit } from "@/server/audit/log";
import type { CurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";

/** A checkout with no activity for this long counts as abandoned in the admin. */
export const ABANDONED_AFTER_MINUTES = 60;

export const ABANDONED_SORTS = ["date", "email"] as const;
export const ABANDONED_FILTERS = { status: ["open", "reminded", "recovered"] } as const;
export type AbandonedTableParams = TableParams<
  (typeof ABANDONED_SORTS)[number],
  keyof typeof ABANDONED_FILTERS
>;

function statusWhere(status: string | undefined, now: Date): Prisma.CartWhereInput {
  const idle = new Date(now.getTime() - ABANDONED_AFTER_MINUTES * 60_000);
  const open: Prisma.CartWhereInput = {
    recoveredOrderId: null,
    abandonedEmailSentAt: null,
    updatedAt: { lt: idle },
    items: { some: {} },
  };
  const reminded: Prisma.CartWhereInput = {
    recoveredOrderId: null,
    abandonedEmailSentAt: { not: null },
    items: { some: {} },
  };
  const recovered: Prisma.CartWhereInput = {
    recoveredOrderId: { not: null },
    abandonedEmailSentAt: { not: null },
  };
  if (status === "open") return open;
  if (status === "reminded") return reminded;
  if (status === "recovered") return recovered;
  return { OR: [open, reminded, recovered] };
}

export async function listAbandonedCheckouts(params: AbandonedTableParams) {
  const now = new Date();
  const where: Prisma.CartWhereInput = {
    email: { not: null },
    checkoutStartedAt: { not: null },
    ...(params.q.trim() ? { email: { contains: params.q.trim(), mode: "insensitive" } } : {}),
    ...statusWhere(params.filters.status, now),
  };
  const [rows, total] = await Promise.all([
    db.cart.findMany({
      where,
      orderBy: [
        params.sort === "email" ? { email: params.dir } : { updatedAt: params.dir },
        { id: "asc" },
      ],
      skip: (params.page - 1) * ADMIN_PAGE_SIZE,
      take: ADMIN_PAGE_SIZE,
      select: {
        id: true,
        email: true,
        currency: true,
        updatedAt: true,
        checkoutStartedAt: true,
        abandonedEmailSentAt: true,
        recoveredOrderId: true,
        user: { select: { id: true, name: true } },
        items: {
          orderBy: { id: "asc" },
          select: {
            quantity: true,
            variant: {
              select: {
                priceCents: true,
                title: true,
                isDefault: true,
                product: { select: { title: true } },
              },
            },
          },
        },
      },
    }),
    db.cart.count({ where }),
  ]);
  const orderIds = rows.flatMap((r) => (r.recoveredOrderId ? [r.recoveredOrderId] : []));
  const orders = orderIds.length
    ? await db.order.findMany({
        where: { id: { in: orderIds } },
        select: { id: true, number: true, totalCents: true, currency: true },
      })
    : [];
  const orderById = new Map(orders.map((o) => [o.id, o]));
  return {
    total,
    rows: rows.map((r) => ({
      ...r,
      // Base-currency value at today's prices.
      valueCents: r.items.reduce((sum, i) => sum + i.quantity * i.variant.priceCents, 0),
      order: r.recoveredOrderId ? (orderById.get(r.recoveredOrderId) ?? null) : null,
    })),
  };
}

/** Last 30 days: how many checkouts were abandoned, reminded and won back. */
export async function abandonedStats(days = 30) {
  const since = new Date(Date.now() - days * 86_400_000);
  const idle = new Date(Date.now() - ABANDONED_AFTER_MINUTES * 60_000);
  const [row] = await db.$queryRaw<
    { abandoned: number; reminded: number; recovered: number; revenue: number }[]
  >`
    SELECT
      COUNT(*) FILTER (WHERE c."abandonedEmailSentAt" IS NOT NULL
                          OR (c."recoveredOrderId" IS NULL AND c."updatedAt" < ${idle}))::int AS abandoned,
      COUNT(*) FILTER (WHERE c."abandonedEmailSentAt" IS NOT NULL)::int AS reminded,
      COUNT(o.id)::int AS recovered,
      COALESCE(SUM(o."baseTotalCents" - ROUND(o."refundedCents" / o."exchangeRate")), 0)::int AS revenue
    FROM "Cart" c
    LEFT JOIN "Order" o ON o.id = c."recoveredOrderId"
      AND c."abandonedEmailSentAt" IS NOT NULL
      AND o."createdAt" >= c."abandonedEmailSentAt"
    WHERE c.email IS NOT NULL AND c."checkoutStartedAt" >= ${since}`;
  return row ?? { abandoned: 0, reminded: 0, recovered: 0, revenue: 0 };
}

// ───────────────────────── Settings ─────────────────────────

export const reminderSettingsSchema = z.object({
  enabled: z.boolean(),
  delayHours: z
    .number({ error: "Enter a number of hours." })
    .int("Enter a whole number of hours.")
    .min(1, "Wait at least 1 hour.")
    .max(72, "Send it within 72 hours, or it's too late to help."),
});

export async function getReminderSettings() {
  const s = await db.storeSettings.findUnique({
    where: { id: 1 },
    select: { abandonedCartEmailEnabled: true, abandonedCartDelayHours: true },
  });
  return {
    enabled: s?.abandonedCartEmailEnabled ?? false,
    delayHours: s?.abandonedCartDelayHours ?? 4,
  };
}

export async function saveReminderSettings(
  input: z.output<typeof reminderSettingsSchema>,
  actor: CurrentUser,
) {
  await db.$transaction(async (tx) => {
    const before = await tx.storeSettings.upsert({
      where: { id: 1 },
      create: {},
      update: {},
      select: { abandonedCartEmailEnabled: true, abandonedCartDelayHours: true },
    });
    await tx.storeSettings.update({
      where: { id: 1 },
      data: {
        abandonedCartEmailEnabled: input.enabled,
        abandonedCartDelayHours: input.delayHours,
      },
    });
    await audit(
      actor,
      {
        action: "settings.abandonedCheckouts.update",
        entityType: "settings",
        summary: `${input.enabled ? `Turned on abandoned-checkout reminders (after ${input.delayHours} h)` : "Turned off abandoned-checkout reminders"}`,
        diff: {
          enabled: [before.abandonedCartEmailEnabled, input.enabled],
          delayHours: [before.abandonedCartDelayHours, input.delayHours],
        },
      },
      tx,
    );
  });
}
