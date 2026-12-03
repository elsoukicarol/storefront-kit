"use client";

import {
  BadgeCheckIcon,
  EyeIcon,
  EyeOffIcon,
  MessageSquareReplyIcon,
  StarIcon,
  Trash2Icon,
} from "lucide-react";
import Link from "next/link";
import { useId, useState, useTransition } from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/admin/confirm-dialog";
import { ToneBadge } from "@/components/admin/page";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { REVIEW_STATUS_LABEL, REVIEW_STATUS_TONE, type ReviewStatus } from "@/lib/reviews/reviews";
import {
  deleteReviewsAction,
  replyToReviewAction,
  setReviewStatusAction,
} from "@/server/actions/admin/reviews";

export type ReviewRow = {
  id: string;
  rating: number;
  title: string | null;
  body: string;
  authorName: string;
  status: ReviewStatus;
  isVerifiedPurchase: boolean;
  reply: string | null;
  date: string;
  product: { id: string; title: string; slug: string };
  customer: { id: string; email: string } | null;
};

function Stars({ rating }: { rating: number }) {
  return (
    <span className="inline-flex items-center" role="img" aria-label={`${rating} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <StarIcon
          key={n}
          aria-hidden
          className={
            n <= rating ? "size-3.5 fill-current text-foreground" : "size-3.5 text-muted-foreground"
          }
        />
      ))}
    </span>
  );
}

export function ReviewTable({ rows }: { rows: ReviewRow[] }) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [replying, setReplying] = useState<ReviewRow | null>(null);
  const [pending, startTransition] = useTransition();
  const allSelected = rows.length > 0 && rows.every((r) => selected.has(r.id));

  const setStatus = (ids: string[], status: ReviewStatus) =>
    startTransition(async () => {
      const r = await setReviewStatusAction(ids, status);
      if (!r.ok) {
        toast.error(r.error);
        return;
      }
      const n = r.data.changed;
      toast.success(
        n === 0
          ? "Nothing to change."
          : `${n} review${n === 1 ? "" : "s"} ${status === "APPROVED" ? "published" : status === "HIDDEN" ? "hidden" : "moved to pending"}.`,
      );
      setSelected(new Set());
    });

  const ids = [...selected];
  return (
    <>
      <div
        className="flex flex-wrap items-center gap-2 border-b px-3 py-2 text-sm"
        aria-label="Bulk actions"
        role="toolbar"
      >
        <label className="flex items-center gap-2">
          <input
            type="checkbox"
            className="size-4 accent-primary"
            checked={allSelected}
            onChange={(e) =>
              setSelected(e.target.checked ? new Set(rows.map((r) => r.id)) : new Set())
            }
          />
          {selected.size > 0 ? `${selected.size} selected` : "Select all"}
        </label>
        {selected.size > 0 && (
          <>
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => setStatus(ids, "APPROVED")}
            >
              <EyeIcon /> Publish
            </Button>
            <Button
              size="sm"
              variant="outline"
              disabled={pending}
              onClick={() => setStatus(ids, "HIDDEN")}
            >
              <EyeOffIcon /> Hide
            </Button>
            <ConfirmDialog
              trigger={
                <Button size="sm" variant="outline" disabled={pending}>
                  <Trash2Icon /> Delete
                </Button>
              }
              title={`Delete ${selected.size} review${selected.size === 1 ? "" : "s"}?`}
              description="Deleted reviews can't be restored. To take a review off the store but keep it, hide it instead."
              confirmLabel="Delete"
              onConfirm={async () => {
                const r = await deleteReviewsAction(ids);
                if (r.ok) {
                  toast.success("Deleted.");
                  setSelected(new Set());
                } else toast.error(r.error);
              }}
            />
          </>
        )}
      </div>
      <ul className="divide-y">
        {rows.map((r) => (
          <li key={r.id} className="flex gap-3 px-3 py-3 text-sm">
            <input
              type="checkbox"
              className="mt-1 size-4 shrink-0 accent-primary"
              aria-label={`Select review by ${r.authorName}`}
              checked={selected.has(r.id)}
              onChange={(e) => {
                const next = new Set(selected);
                if (e.target.checked) next.add(r.id);
                else next.delete(r.id);
                setSelected(next);
              }}
            />
            <article className="min-w-0 flex-1" aria-label={`Review by ${r.authorName}`}>
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <Stars rating={r.rating} />
                <ToneBadge tone={REVIEW_STATUS_TONE[r.status]}>
                  {REVIEW_STATUS_LABEL[r.status]}
                </ToneBadge>
                <Link
                  href={`/admin/reviews?product=${r.product.id}`}
                  className="text-muted-foreground hover:underline"
                >
                  {r.product.title}
                </Link>
              </div>
              {r.title && <p className="mt-1 font-medium">{r.title}</p>}
              <p className="mt-1 whitespace-pre-line">{r.body}</p>
              <p className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span>
                  {r.authorName}
                  {r.customer && (
                    <>
                      {" · "}
                      <Link href={`/admin/customers/${r.customer.id}`} className="hover:underline">
                        {r.customer.email}
                      </Link>
                    </>
                  )}
                </span>
                {r.isVerifiedPurchase && (
                  <span className="inline-flex items-center gap-1">
                    <BadgeCheckIcon className="size-3.5" aria-hidden /> Verified purchase
                  </span>
                )}
                <span>{r.date}</span>
              </p>
              {r.reply && (
                <div className="mt-2 rounded-md bg-muted px-3 py-2">
                  <p className="text-xs font-medium text-muted-foreground">Your reply</p>
                  <p className="whitespace-pre-line">{r.reply}</p>
                </div>
              )}
              <div className="mt-2 flex flex-wrap gap-1">
                {r.status !== "APPROVED" && (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={pending}
                    onClick={() => setStatus([r.id], "APPROVED")}
                  >
                    <EyeIcon /> Publish
                  </Button>
                )}
                {r.status !== "HIDDEN" && (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => setStatus([r.id], "HIDDEN")}
                  >
                    <EyeOffIcon /> Hide
                  </Button>
                )}
                <Button size="sm" variant="ghost" onClick={() => setReplying(r)}>
                  <MessageSquareReplyIcon /> {r.reply ? "Edit reply" : "Reply"}
                </Button>
              </div>
            </article>
          </li>
        ))}
      </ul>
      <Dialog open={replying !== null} onOpenChange={(o) => !o && setReplying(null)}>
        <DialogContent>
          {replying && (
            <ReplyForm key={replying.id} review={replying} onDone={() => setReplying(null)} />
          )}
        </DialogContent>
      </Dialog>
    </>
  );
}

function ReplyForm({ review, onDone }: { review: ReviewRow; onDone: () => void }) {
  const id = useId();
  const [text, setText] = useState(review.reply ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const send = (reply: string) =>
    startTransition(async () => {
      const r = await replyToReviewAction({ id: review.id, reply });
      if (r.ok) {
        toast.success(reply.trim() ? "Reply saved." : "Reply removed.");
        onDone();
      } else setError(r.fieldErrors?.reply ?? r.error);
    });
  return (
    <>
      <DialogHeader>
        <DialogTitle>Reply to {review.authorName}</DialogTitle>
        <DialogDescription>
          Shown under the review on the product page
          {review.status === "APPROVED" ? "." : " once the review is published."}
        </DialogDescription>
      </DialogHeader>
      <form
        id={id}
        onSubmit={(e) => {
          e.preventDefault();
          send(text);
        }}
        className="grid gap-1.5"
      >
        <Label htmlFor={`${id}-reply`}>Reply</Label>
        <Textarea
          id={`${id}-reply`}
          rows={5}
          maxLength={2000}
          value={text}
          onChange={(e) => setText(e.target.value)}
          aria-invalid={!!error}
          aria-describedby={error ? `${id}-reply-error` : undefined}
        />
        {error && (
          <p id={`${id}-reply-error`} className="text-sm text-destructive">
            {error}
          </p>
        )}
      </form>
      <DialogFooter>
        {review.reply && (
          <Button variant="ghost" className="mr-auto" disabled={pending} onClick={() => send("")}>
            Remove reply
          </Button>
        )}
        <Button variant="outline" onClick={onDone} disabled={pending}>
          Cancel
        </Button>
        <Button type="submit" form={id} disabled={pending || !text.trim()}>
          {pending ? "Saving…" : "Save reply"}
        </Button>
      </DialogFooter>
    </>
  );
}
