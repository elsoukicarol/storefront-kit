import "server-only";

import type { Prisma } from "@/generated/prisma/client";
import { ADMIN_PAGE_SIZE, type TableParams } from "@/lib/admin/table-params";
import { REVIEW_STATUSES, type ReviewStatus } from "@/lib/reviews/reviews";
import { db } from "@/server/db";

export const REVIEW_SORTS = ["date", "rating"] as const;
export const REVIEW_FILTERS = {
  status: REVIEW_STATUSES,
  rating: ["1", "2", "3", "4", "5"],
  product: "any",
} as const;
export type ReviewTableParams = TableParams<
  (typeof REVIEW_SORTS)[number],
  keyof typeof REVIEW_FILTERS
>;

function reviewWhere(params: ReviewTableParams): Prisma.ReviewWhereInput {
  const and: Prisma.ReviewWhereInput[] = [];
  const q = params.q.trim();
  if (q) {
    and.push({
      OR: [
        { authorName: { contains: q, mode: "insensitive" } },
        { title: { contains: q, mode: "insensitive" } },
        { body: { contains: q, mode: "insensitive" } },
        { product: { title: { contains: q, mode: "insensitive" } } },
        { user: { email: { contains: q, mode: "insensitive" } } },
      ],
    });
  }
  if (params.filters.status) and.push({ status: params.filters.status as ReviewStatus });
  if (params.filters.rating) and.push({ rating: Number(params.filters.rating) });
  if (params.filters.product) and.push({ productId: params.filters.product });
  return { AND: and };
}

export async function listReviews(params: ReviewTableParams) {
  const where = reviewWhere(params);
  const orderBy: Prisma.ReviewOrderByWithRelationInput[] =
    params.sort === "rating"
      ? [{ rating: params.dir }, { createdAt: "desc" }]
      : [{ createdAt: params.dir }];
  const [rows, total] = await Promise.all([
    db.review.findMany({
      where,
      orderBy: [...orderBy, { id: "asc" }],
      skip: (params.page - 1) * ADMIN_PAGE_SIZE,
      take: ADMIN_PAGE_SIZE,
      select: {
        id: true,
        rating: true,
        title: true,
        body: true,
        authorName: true,
        status: true,
        isVerifiedPurchase: true,
        reply: true,
        createdAt: true,
        product: { select: { id: true, title: true, slug: true } },
        user: { select: { id: true, email: true } },
      },
    }),
    db.review.count({ where }),
  ]);
  return { rows, total };
}
export type AdminReviewRow = Awaited<ReturnType<typeof listReviews>>["rows"][number];

export async function reviewCounts() {
  const grouped = await db.review.groupBy({ by: ["status"], _count: true });
  const count = (s: ReviewStatus) => grouped.find((g) => g.status === s)?._count ?? 0;
  return { pending: count("PENDING"), approved: count("APPROVED"), hidden: count("HIDDEN") };
}
