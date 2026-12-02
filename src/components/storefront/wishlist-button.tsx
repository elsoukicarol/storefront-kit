"use client";

import { HeartIcon } from "lucide-react";
import Link from "next/link";
import { useOptimistic, useTransition } from "react";
import { toast } from "sonner";

import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { toggleWishlistAction } from "@/server/actions/account";

type WishlistButtonProps = {
  productId: string;
  productTitle: string;
  wishlisted: boolean;
  signedIn: boolean;
  /** Where to come back to after signing in. */
  returnTo: string;
  className?: string;
};

export function WishlistButton({
  productId,
  productTitle,
  wishlisted,
  signedIn,
  returnTo,
  className,
}: WishlistButtonProps) {
  const [optimistic, setOptimistic] = useOptimistic(wishlisted);
  const [, startTransition] = useTransition();
  const label = optimistic
    ? `Remove ${productTitle} from wishlist`
    : `Save ${productTitle} to wishlist`;
  const classes = cn("size-11 shrink-0", className);

  if (!signedIn) {
    return (
      <Button variant="outline" size="icon-lg" className={classes} asChild>
        <Link
          href={`/sign-in?callbackUrl=${encodeURIComponent(returnTo)}`}
          aria-label={`Sign in to save ${productTitle} to your wishlist`}
          title="Sign in to use your wishlist"
        >
          <HeartIcon />
        </Link>
      </Button>
    );
  }

  return (
    <Button
      type="button"
      variant="outline"
      size="icon-lg"
      className={classes}
      aria-pressed={optimistic}
      aria-label={label}
      title={label}
      onClick={() =>
        startTransition(async () => {
          setOptimistic(!optimistic);
          const result = await toggleWishlistAction(productId);
          if (!result.ok) toast.error("We couldn't update your wishlist. Please try again.");
          else
            toast.success(
              result.wishlisted ? "Saved to your wishlist." : "Removed from your wishlist.",
            );
        })
      }
    >
      <HeartIcon className={cn(optimistic && "fill-current text-destructive")} />
    </Button>
  );
}
