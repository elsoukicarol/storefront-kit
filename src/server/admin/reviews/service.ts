import "server-only";

import type { ReviewStatus } from "@/lib/reviews/reviews";
import { UserFacingError } from "@/server/admin/action";
import { auditMany } from "@/server/audit/log";
import type { CurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { recomputeProductRatings } from "@/server/reviews/service";

const VERB: Record<ReviewStatus, string> = {
  APPROVED: "Published",
  HIDDEN: "Hid",
  PENDING: "Moved back to pending",
};

function describe(r: { authorName: string; rating: number; product: { title: string } }) {
  return `${r.rating}★ review by ${r.authorName} on ${r.product.title}`;
}

const reviewSelect = {
  id: true,
  status: true,
  productId: true,
  authorName: true,
  rating: true,
  product: { select: { title: true } },
} as const;

/** Approve, hide or re-queue reviews; returns the products whose ratings changed. */
export async function setReviewStatus(ids: string[], status: ReviewStatus, actor: CurrentUser) {
  return db.$transaction(async (tx) => {
    const reviews = await tx.review.findMany({
      where: { id: { in: ids }, status: { not: status } },
      select: reviewSelect,
    });
    if (reviews.length === 0) return { productIds: [], changed: 0 };
    await tx.review.updateMany({
      where: { id: { in: reviews.map((r) => r.id) } },
      data: { status },
    });
    const products = reviews.map((r) => r.productId);
    await recomputeProductRatings(tx, products);
    await auditMany(
      actor,
      reviews.map((r) => ({
        action: `review.${status.toLowerCase()}`,
        entityType: "review",
        entityId: r.id,
        summary: `${VERB[status]} ${describe(r)}`,
        diff: { status: [r.status, status] },
      })),
      tx,
    );
    return { productIds: [...new Set(products)], changed: reviews.length };
  });
}

/** Public reply under the review; null removes it. */
export async function replyToReview(id: string, reply: string | null, actor: CurrentUser) {
  return db.$transaction(async (tx) => {
    const review = await tx.review.findUnique({
      where: { id },
      select: { ...reviewSelect, reply: true },
    });
    if (!review) throw new UserFacingError("That review no longer exists.");
    await tx.review.update({
      where: { id },
      data: reply
        ? { reply, repliedAt: new Date(), repliedById: actor.id }
        : { reply: null, repliedAt: null, repliedById: null },
    });
    await auditMany(
      actor,
      [
        {
          action: reply ? "review.reply" : "review.reply.delete",
          entityType: "review",
          entityId: id,
          summary: `${reply ? (review.reply ? "Edited the reply to" : "Replied to") : "Removed the reply to"} ${describe(review)}`,
          diff: { reply: [review.reply, reply] },
        },
      ],
      tx,
    );
    return review.productId;
  });
}

export async function deleteReviews(ids: string[], actor: CurrentUser) {
  return db.$transaction(async (tx) => {
    const reviews = await tx.review.findMany({ where: { id: { in: ids } }, select: reviewSelect });
    if (reviews.length === 0) return [];
    await tx.review.deleteMany({ where: { id: { in: reviews.map((r) => r.id) } } });
    const products = reviews.map((r) => r.productId);
    await recomputeProductRatings(tx, products);
    await auditMany(
      actor,
      reviews.map((r) => ({
        action: "review.delete",
        entityType: "review",
        entityId: r.id,
        summary: `Deleted ${describe(r)}`,
      })),
      tx,
    );
    return [...new Set(products)];
  });
}
