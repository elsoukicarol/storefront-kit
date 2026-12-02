"use server";

import { updateTag } from "next/cache";
import { cookies } from "next/headers";
import { z } from "zod";

import { issuesByPath } from "@/lib/products/editor";
import { reviewInputSchema } from "@/lib/reviews/reviews";
import { getCurrentUser } from "@/server/auth/session";
import { CATALOG_TAG } from "@/server/catalog/queries";
import { CURRENCY_COOKIE, getCurrencies } from "@/server/currency";
import { db } from "@/server/db";
import { consume, rateLimitKey, REVIEW_LIMITS } from "@/server/providers/rate-limit";
import { submitReview } from "@/server/reviews/service";
import { getBrand } from "@/server/settings/brand";

export type ActionResult = { ok: true; message: string } | { ok: false; message: string };

/** Remember the shopper's display currency (only currencies the store sells in). */
export async function setCurrencyAction(code: string): Promise<ActionResult> {
  const currencies = await getCurrencies();
  if (!currencies.some((c) => c.code === code)) {
    return { ok: false, message: "That currency isn't available." };
  }
  (await cookies()).set(CURRENCY_COOKIE, code, {
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    httpOnly: true,
  });
  return { ok: true, message: `Prices are now shown in ${code}.` };
}

const newsletterSchema = z.object({
  email: z
    .email()
    .max(254)
    .transform((e) => e.trim().toLowerCase()),
  // Honeypot: real people never see or fill this field.
  company: z.string().max(0).optional(),
});

/**
 * Newsletter signup. The response is the same whether or not the address was
 * already subscribed, so the form can't be used to check who's on the list.
 */
export async function subscribeToNewsletterAction(
  _prev: ActionResult | null,
  formData: FormData,
): Promise<ActionResult> {
  const parsed = newsletterSchema.safeParse({
    email: formData.get("email"),
    company: formData.get("company") ?? undefined,
  });
  if (!parsed.success) {
    return { ok: false, message: "Please enter a valid email address." };
  }
  const success: ActionResult = { ok: true, message: "Thanks! You're on the list." };
  if (parsed.data.company) return success; // bot: pretend it worked

  await db.newsletterSubscriber.upsert({
    where: { email: parsed.data.email },
    create: { email: parsed.data.email, source: "footer" },
    update: { unsubscribedAt: null },
  });
  return success;
}

export type ReviewActionResult =
  { ok: true; message: string } | { ok: false; message: string; errors?: Record<string, string> };

/** Write or edit the signed-in customer's review of a product. */
export async function submitReviewAction(input: unknown): Promise<ReviewActionResult> {
  const [user, brand] = await Promise.all([getCurrentUser(), getBrand()]);
  if (!brand.features.reviews) return { ok: false, message: "Reviews are turned off." };
  if (!user) return { ok: false, message: "Please sign in to write a review." };
  const parsed = reviewInputSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Please check the highlighted fields.",
      errors: issuesByPath(parsed.error),
    };
  }
  if (!(await consume(rateLimitKey("review:user", user.id), REVIEW_LIMITS.submitPerUser))) {
    return { ok: false, message: "You've sent a lot of reviews. Please try again later." };
  }
  const result = await submitReview(user.id, parsed.data);
  if (!result.ok) return result;
  // An edited review that was published comes off the page until it's approved again.
  updateTag(`reviews:${parsed.data.productId}`);
  updateTag(CATALOG_TAG);
  return {
    ok: true,
    message: "Thanks for your review! It will appear once the store has approved it.",
  };
}
