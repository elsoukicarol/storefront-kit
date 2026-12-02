import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import type { z } from "zod";

import type { reviewInputSchema } from "@/lib/reviews/reviews";
import { db } from "@/server/db";

type Tx = Prisma.TransactionClient;

/**
 * Keep Product.ratingAvg / ratingCount (used by product cards and sorting) in
 * step with the published reviews. Call inside the transaction that changed them.
 */
export async function recomputeProductRatings(tx: Tx, productIds: Iterable<string>) {
  for (const productId of new Set(productIds)) {
    const agg = await tx.review.aggregate({
      where: { productId, status: "APPROVED" },
      _avg: { rating: true },
      _count: true,
    });
    await tx.product.updateMany({
      where: { id: productId },
      data: {
        ratingAvg: agg._count > 0 ? Math.round((agg._avg.rating ?? 0) * 100) / 100 : null,
        ratingCount: agg._count,
      },
    });
  }
}

/** Paid (or paid-then-shipped) orders only: a cancelled checkout isn't a purchase. */
async function hasBought(userId: string, productId: string) {
  const order = await db.order.findFirst({
    where: {
      userId,
      status: { in: ["PAID", "PROCESSING", "SHIPPED", "DELIVERED"] },
      items: { some: { productId } },
    },
    select: { id: true },
  });
  return order !== null;
}

export type SubmitReviewResult = { ok: true; status: "PENDING" } | { ok: false; message: string };

/**
 * One review per customer per product; sending again edits it. Every new or
 * edited review waits for approval, so nothing appears unmoderated.
 */
export async function submitReview(
  userId: string,
  input: z.output<typeof reviewInputSchema>,
): Promise<SubmitReviewResult> {
  const product = await db.product.findUnique({
    where: { id: input.productId },
    select: { status: true },
  });
  if (!product || product.status !== "ACTIVE") {
    return { ok: false, message: "This product can't be reviewed." };
  }
  const verified = await hasBought(userId, input.productId);
  const data = {
    rating: input.rating,
    title: input.title,
    body: input.body,
    authorName: input.authorName,
    isVerifiedPurchase: verified,
    status: "PENDING" as const,
  };
  await db.$transaction(async (tx) => {
    await tx.review.upsert({
      where: { productId_userId: { productId: input.productId, userId } },
      create: { ...data, productId: input.productId, userId },
      update: { ...data, createdAt: new Date() },
    });
    // An edited review that was published goes back to the queue.
    await recomputeProductRatings(tx, [input.productId]);
  });
  return { ok: true, status: "PENDING" };
}

export function getOwnReview(userId: string, productId: string) {
  return db.review.findUnique({
    where: { productId_userId: { productId, userId } },
    select: { rating: true, title: true, body: true, authorName: true, status: true },
  });
}
