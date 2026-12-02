import { StarIcon } from "lucide-react";

import { cn } from "cn";

type RatingStarsProps = { rating: number; count?: number; className?: string; size?: "sm" | "md" };

export function RatingStars({ rating, count, className, size = "sm" }: RatingStarsProps) {
  const rounded = Math.round(rating * 2) / 2;
  const icon = size === "sm" ? "size-3.5" : "size-5";
  return (
    <span className={cn("inline-flex items-center gap-1", className)}>
      <span className="sr-only">
        Rated {rating.toFixed(1)} out of 5{count !== undefined ? `, ${count} reviews` : ""}
      </span>
      <span className="flex text-accent" aria-hidden>
        {[1, 2, 3, 4, 5].map((star) => (
          <StarIcon
            key={star}
            className={cn(
              icon,
              star <= rounded
                ? "fill-current"
                : star - 0.5 === rounded
                  ? "fill-current opacity-50"
                  : "opacity-30",
            )}
          />
        ))}
      </span>
      {count !== undefined && (
        <span className="text-xs text-muted-foreground" aria-hidden>
          ({count})
        </span>
      )}
    </span>
  );
}
