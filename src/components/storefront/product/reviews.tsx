import { CheckCircle2Icon } from "lucide-react";

import { getProductReviews } from "@/server/catalog/queries";

import { RatingStars } from "../rating-stars";

export async function ProductReviews({
  productId,
  locale,
  form,
}: {
  productId: string;
  locale: string;
  /** The visitor's "write a review" area (dynamic, so it streams in on its own). */
  form?: React.ReactNode;
}) {
  const { reviews, distribution, count, average } = await getProductReviews(productId);
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });

  return (
    <section aria-labelledby="reviews-heading" className="border-t pt-16">
      <h2 id="reviews-heading" className="text-2xl font-semibold tracking-tight">
        Reviews
      </h2>
      {form && <div className="mt-4">{form}</div>}
      {count === 0 || average === null ? (
        <p className="mt-4 text-muted-foreground">No reviews yet.</p>
      ) : (
        <div className="mt-8 grid gap-12 lg:grid-cols-[16rem_1fr]">
          <div>
            <p className="text-4xl font-semibold">{average.toFixed(1)}</p>
            <RatingStars rating={average} size="md" className="mt-2" />
            <p className="mt-1 text-sm text-muted-foreground">
              Based on {count} {count === 1 ? "review" : "reviews"}
            </p>
            <dl className="mt-6 space-y-2">
              {distribution.map((d) => (
                <div key={d.stars} className="flex items-center gap-3 text-sm">
                  <dt className="w-12">{d.stars} star</dt>
                  <dd className="flex flex-1 items-center gap-2">
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                      <span
                        className="block h-full bg-accent"
                        style={{ width: `${(d.count / count) * 100}%` }}
                      />
                    </span>
                    <span className="w-6 text-right text-muted-foreground">{d.count}</span>
                  </dd>
                </div>
              ))}
            </dl>
          </div>
          <ul className="divide-y">
            {reviews.map((review) => (
              <li key={review.id} className="py-6 first:pt-0">
                <article>
                  <RatingStars rating={review.rating} />
                  {review.title && <h3 className="mt-2 font-sans font-semibold">{review.title}</h3>}
                  <p className="mt-2 text-sm leading-relaxed">{review.body}</p>
                  <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    <span>{review.authorName}</span>
                    <time dateTime={review.createdAt.toISOString()}>
                      {date.format(review.createdAt)}
                    </time>
                    {review.isVerifiedPurchase && (
                      <span className="inline-flex items-center gap-1">
                        <CheckCircle2Icon className="size-3.5" aria-hidden /> Verified purchase
                      </span>
                    )}
                  </p>
                  {review.reply && (
                    <div className="mt-4 rounded-md bg-muted p-4 text-sm">
                      <p className="font-medium">Reply from the store</p>
                      <p className="mt-1">{review.reply}</p>
                    </div>
                  )}
                </article>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
