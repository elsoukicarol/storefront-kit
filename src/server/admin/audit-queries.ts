import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { ADMIN_PAGE_SIZE } from "@/lib/admin/table-params";
import { db } from "@/server/db";

export const AUDIT_ENTITY_TYPES = [
  "product",
  "variant",
  "collection",
  "user",
  "staffInvite",
  "settings",
  "order",
] as const;

export type AuditFilters = {
  q: string;
  entityType?: string;
  actor?: string;
  from?: string;
  to?: string;
  page: number;
};

const isDate = (v: string | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

export async function listAuditLog(filters: AuditFilters) {
  const where: Prisma.AuditLogWhereInput = {
    ...(filters.q && {
      OR: [
        { summary: { contains: filters.q, mode: "insensitive" } },
        { action: { contains: filters.q, mode: "insensitive" } },
        { entityId: filters.q },
      ],
    }),
    ...(filters.entityType && { entityType: filters.entityType }),
    ...(filters.actor && { actorEmail: filters.actor }),
    ...((isDate(filters.from) || isDate(filters.to)) && {
      createdAt: {
        ...(isDate(filters.from) && { gte: new Date(`${filters.from}T00:00:00Z`) }),
        ...(isDate(filters.to) && {
          lt: new Date(new Date(`${filters.to}T00:00:00Z`).getTime() + 86_400_000),
        }),
      },
    }),
  };
  const [total, rows, actors] = await Promise.all([
    db.auditLog.count({ where }),
    db.auditLog.findMany({
      where,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: (filters.page - 1) * ADMIN_PAGE_SIZE,
      take: ADMIN_PAGE_SIZE,
    }),
    db.auditLog.findMany({
      distinct: ["actorEmail"],
      select: { actorEmail: true },
      orderBy: { actorEmail: "asc" },
      take: 200,
    }),
  ]);
  return { total, rows, actors: actors.map((a) => a.actorEmail) };
}

/** Latest entries about one thing (product page sidebar). */
export async function auditFor(entityType: string, entityId: string, take = 10) {
  return db.auditLog.findMany({
    where: { entityType, entityId },
    orderBy: { createdAt: "desc" },
    take,
    select: { id: true, summary: true, actorEmail: true, createdAt: true },
  });
}
