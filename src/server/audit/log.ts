import "server-only";

import { headers } from "next/headers";

import { Prisma } from "@/generated/prisma/client";
import type { AuditDiff } from "@/lib/audit/diff";
import type { CurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { clientIp } from "@/server/providers/rate-limit";

type Tx = Prisma.TransactionClient;

export type AuditEntry = {
  /** "<entity>.<verb>", e.g. "product.update", "inventory.adjust", "staff.invite". */
  action: string;
  entityType: string;
  entityId?: string | null;
  /** One human sentence: "Updated Linen Shirt (price, stock)". */
  summary: string;
  diff?: AuditDiff | null;
};

async function requestIp(): Promise<string | null> {
  try {
    const ip = clientIp(await headers());
    return ip === "unknown" ? null : ip;
  } catch {
    return null; // outside a request (scripts)
  }
}

/**
 * Record who did what. Pass the transaction client so the audit row commits
 * (or rolls back) together with the change it describes.
 */
export async function audit(
  actor: Pick<CurrentUser, "id" | "email">,
  entry: AuditEntry,
  tx: Tx = db,
): Promise<void> {
  await auditMany(actor, [entry], tx);
}

export async function auditMany(
  actor: Pick<CurrentUser, "id" | "email">,
  entries: AuditEntry[],
  tx: Tx = db,
) {
  if (entries.length === 0) return;
  const ip = await requestIp();
  await tx.auditLog.createMany({
    data: entries.map((e) => ({
      actorId: actor.id,
      actorEmail: actor.email,
      action: e.action,
      entityType: e.entityType,
      entityId: e.entityId ?? null,
      summary: e.summary.slice(0, 500),
      diff: e.diff ? (e.diff as Prisma.InputJsonValue) : Prisma.DbNull,
      ip,
    })),
  });
}
