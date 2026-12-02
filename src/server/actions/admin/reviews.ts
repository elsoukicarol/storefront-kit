"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";

import { REVIEW_STATUSES, reviewReplySchema } from "@/lib/reviews/reviews";
import { issuesByPath } from "@/lib/products/editor";
import { UserFacingError, withPermission, type ActionResult } from "@/server/admin/action";
import { deleteReviews, replyToReview, setReviewStatus } from "@/server/admin/reviews/service";
import { CATALOG_TAG } from "@/server/catalog/queries";

const idsSchema = z.array(z.string().min(1).max(64)).min(1).max(100);

function parse<T>(schema: z.ZodType<T, unknown>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new UserFacingError("Some fields need attention.", issuesByPath(parsed.error));
  }
  return parsed.data;
}

/** Published reviews and ratings are cached with the catalog. */
function invalidate(productIds: string[]) {
  if (productIds.length === 0) return;
  for (const id of productIds) updateTag(`reviews:${id}`);
  updateTag(CATALOG_TAG);
}

export async function setReviewStatusAction(
  ids: string[],
  status: string,
): Promise<ActionResult<{ changed: number }>> {
  return withPermission("reviews.moderate", async (user) => {
    const { productIds, changed } = await setReviewStatus(
      parse(idsSchema, ids),
      parse(z.enum(REVIEW_STATUSES), status),
      user,
    );
    invalidate(productIds);
    refresh();
    return { changed };
  });
}

export async function replyToReviewAction(input: unknown): Promise<ActionResult> {
  return withPermission("reviews.moderate", async (user) => {
    const { id, reply } = parse(reviewReplySchema, input);
    invalidate([await replyToReview(id, reply, user)]);
    refresh();
  });
}

export async function deleteReviewsAction(ids: string[]): Promise<ActionResult> {
  return withPermission("reviews.moderate", async (user) => {
    invalidate(await deleteReviews(parse(idsSchema, ids), user));
    refresh();
  });
}
