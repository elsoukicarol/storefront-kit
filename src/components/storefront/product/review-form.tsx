"use client";

import { StarIcon } from "lucide-react";
import { useId, useState, useTransition } from "react";

import { cn } from "cn";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { submitReviewAction } from "@/server/actions/storefront";

export type OwnReview = {
  rating: number;
  title: string | null;
  body: string;
  authorName: string;
  status: "PENDING" | "APPROVED" | "HIDDEN";
};

const STATUS_TEXT: Record<OwnReview["status"], string> = {
  PENDING: "Your review is waiting for approval.",
  APPROVED: "Your review is published. Thank you!",
  HIDDEN: "Your review isn't shown on this page.",
};

export function ReviewForm({
  productId,
  own,
  defaultName,
}: {
  productId: string;
  own: OwnReview | null;
  defaultName: string;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const [rating, setRating] = useState(own?.rating ?? 0);
  const [hover, setHover] = useState(0);
  const [title, setTitle] = useState(own?.title ?? "");
  const [body, setBody] = useState(own?.body ?? "");
  const [name, setName] = useState(own?.authorName ?? defaultName);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<string | null>(own ? STATUS_TEXT[own.status] : null);
  const [pending, startTransition] = useTransition();

  if (!open) {
    return (
      <div className="flex flex-wrap items-center gap-3">
        {message && (
          <p className="text-sm text-muted-foreground" role="status">
            {message}
          </p>
        )}
        <Button variant="outline" onClick={() => setOpen(true)}>
          {own || message ? "Edit your review" : "Write a review"}
        </Button>
      </div>
    );
  }

  const shown = hover || rating;
  return (
    <form
      aria-labelledby={`${id}-heading`}
      className="grid max-w-xl gap-4 rounded-lg border p-4"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => {
          const r = await submitReviewAction({
            productId,
            rating,
            title,
            body,
            authorName: name,
          });
          if (r.ok) {
            setErrors({});
            setMessage(r.message);
            setOpen(false);
          } else {
            setErrors(r.errors ?? { form: r.message });
          }
        });
      }}
    >
      <h3 id={`${id}-heading`} className="font-sans font-semibold">
        {own ? "Edit your review" : "Write a review"}
      </h3>
      <fieldset aria-describedby={errors.rating ? `${id}-rating-error` : undefined}>
        <legend className="mb-1 text-sm font-medium">Your rating</legend>
        <div className="flex" onMouseLeave={() => setHover(0)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="cursor-pointer p-0.5" onMouseEnter={() => setHover(n)}>
              <input
                type="radio"
                name={`${id}-rating`}
                value={n}
                checked={rating === n}
                onChange={() => setRating(n)}
                className="peer sr-only"
              />
              <StarIcon
                aria-hidden
                className={cn(
                  "size-7 text-accent peer-focus-visible:rounded-sm peer-focus-visible:ring-2 peer-focus-visible:ring-ring",
                  n <= shown ? "fill-current" : "fill-transparent text-muted-foreground",
                )}
              />
              <span className="sr-only">
                {n} star{n === 1 ? "" : "s"}
              </span>
            </label>
          ))}
        </div>
        {errors.rating && (
          <p id={`${id}-rating-error`} className="mt-1 text-sm text-destructive">
            {errors.rating}
          </p>
        )}
      </fieldset>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-title`}>Title (optional)</Label>
        <Input
          id={`${id}-title`}
          value={title}
          maxLength={120}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-body`}>Your review</Label>
        <Textarea
          id={`${id}-body`}
          value={body}
          rows={5}
          maxLength={5000}
          onChange={(e) => setBody(e.target.value)}
          aria-invalid={!!errors.body}
          aria-describedby={errors.body ? `${id}-body-error` : undefined}
        />
        {errors.body && (
          <p id={`${id}-body-error`} className="text-sm text-destructive">
            {errors.body}
          </p>
        )}
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={`${id}-name`}>Name shown with your review</Label>
        <Input
          id={`${id}-name`}
          value={name}
          maxLength={60}
          onChange={(e) => setName(e.target.value)}
          aria-invalid={!!errors.authorName}
          aria-describedby={errors.authorName ? `${id}-name-error` : undefined}
        />
        {errors.authorName && (
          <p id={`${id}-name-error`} className="text-sm text-destructive">
            {errors.authorName}
          </p>
        )}
      </div>
      {errors.form && (
        <p className="text-sm text-destructive" role="alert">
          {errors.form}
        </p>
      )}
      <p className="text-xs text-muted-foreground">
        Reviews are checked before they appear.
        {own?.status === "APPROVED"
          ? " Editing takes your review down until it's approved again."
          : ""}
      </p>
      <div className="flex gap-2">
        <Button type="submit" disabled={pending}>
          {pending ? "Sending…" : "Submit review"}
        </Button>
        <Button type="button" variant="ghost" onClick={() => setOpen(false)} disabled={pending}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
