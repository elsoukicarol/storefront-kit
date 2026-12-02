/** Review rules shared by the storefront form and the admin queue. */
import { z } from "zod";

export const REVIEW_STATUSES = ["PENDING", "APPROVED", "HIDDEN"] as const;
export type ReviewStatus = (typeof REVIEW_STATUSES)[number];

export const REVIEW_STATUS_LABEL: Record<ReviewStatus, string> = {
  PENDING: "Pending",
  APPROVED: "Published",
  HIDDEN: "Hidden",
};

export const REVIEW_STATUS_TONE: Record<ReviewStatus, "warning" | "success" | "muted"> = {
  PENDING: "warning",
  APPROVED: "success",
  HIDDEN: "muted",
};

/** Plain text only: shown as text, never as HTML. Collapses runs of blank lines. */
function plain(max: number, label: string) {
  return z
    .string()
    .transform((s) =>
      s
        .replace(/\r\n?/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim(),
    )
    .pipe(z.string().max(max, `Keep the ${label} under ${max} characters.`));
}

export const reviewInputSchema = z.object({
  productId: z.string().min(1).max(64),
  rating: z
    .number({ error: "Choose a star rating." })
    .int()
    .min(1, "Choose a star rating.")
    .max(5, "Choose a star rating."),
  title: plain(120, "title").transform((t) => t || null),
  body: plain(5000, "review").pipe(
    z.string().min(10, "Tell other shoppers a little more (at least 10 characters)."),
  ),
  authorName: plain(60, "name").pipe(z.string().min(1, "Enter the name to show.")),
});
export type ReviewInput = z.input<typeof reviewInputSchema>;

export const reviewReplySchema = z.object({
  id: z.string().min(1).max(64),
  reply: plain(2000, "reply").transform((r) => r || null),
});

/** "Jane Doe" → "Jane D." so a full name isn't published by default. */
export function defaultReviewName(name: string | null): string {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "";
  if (parts.length === 1) return parts[0]!;
  return `${parts[0]} ${parts.at(-1)![0]!.toUpperCase()}.`;
}
