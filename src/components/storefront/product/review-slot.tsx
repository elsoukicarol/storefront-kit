import Link from "next/link";

import { defaultReviewName } from "@/lib/reviews/reviews";
import { getCurrentUser } from "@/server/auth/session";
import { getOwnReview } from "@/server/reviews/service";

import { ReviewForm } from "./review-form";

/** Per-visitor part of the reviews section: rendered at request time. */
export async function ReviewSlot({ productId, slug }: { productId: string; slug: string }) {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <p className="text-sm text-muted-foreground">
        <Link
          href={`/sign-in?callbackUrl=${encodeURIComponent(`/products/${slug}#reviews-heading`)}`}
          className="font-medium text-foreground underline underline-offset-2"
        >
          Sign in
        </Link>{" "}
        to write a review.
      </p>
    );
  }
  const own = await getOwnReview(user.id, productId);
  return <ReviewForm productId={productId} own={own} defaultName={defaultReviewName(user.name)} />;
}
