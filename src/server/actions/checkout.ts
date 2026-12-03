"use server";

import { after } from "next/server";
import { cookies, headers } from "next/headers";
import type { z } from "zod";

import type { FieldErrors } from "@/lib/account/schemas";
import type { CartLine } from "@/lib/cart/cart";
import { parseGuestLines } from "@/lib/cart/schemas";
import { normalizeCode } from "@/lib/checkout/discounts";
import { placeOrderSchema, quoteRequestSchema } from "@/lib/checkout/schemas";
import { getCurrentUser, type CurrentUser } from "@/server/auth/session";
import { getSavedCartLines } from "@/server/cart/cart";
import { abandonUnpaidOrder, placeOrder } from "@/server/checkout/place-order";
import { quoteCheckout, type CheckoutQuote } from "@/server/checkout/quote";
import { getRequestCurrency } from "@/server/currency";
import { recordCheckout, restoreCart } from "@/server/marketing/abandoned";
import { CHECKOUT_LIMITS, clientIp, consume, rateLimitKey } from "@/server/providers/rate-limit";
import { getBrand } from "@/server/settings/brand";

/** Remembers the unpaid order this browser last sent to the payment page. */
const PENDING_ORDER_COOKIE = "checkout_order";

/** Signed-in shoppers' carts live in the DB; guests send theirs from localStorage. */
async function cartLines(user: CurrentUser | null, guestLines: unknown): Promise<CartLine[]> {
  return user ? getSavedCartLines(user.id) : parseGuestLines(guestLines);
}

/** Recalculate the order summary as the shopper fills in the checkout form. */
export async function quoteCheckoutAction(input: unknown): Promise<CheckoutQuote | null> {
  const parsed = quoteRequestSchema.safeParse(input);
  if (!parsed.success) return null;
  const req = parsed.data;
  const [user, ctx] = await Promise.all([getCurrentUser(), getRequestCurrency()]);
  const email =
    user?.email ?? (req.email && /^\S+@\S+\.\S+$/.test(req.email) ? req.email.toLowerCase() : null);
  const lines = await cartLines(user, req.guestLines);
  if (email && lines.length > 0) {
    trackCheckout(user, req.checkoutId, email, lines, ctx.code, req.discountCode);
  }
  return quoteCheckout({
    lines,
    ctx,
    email,
    userId: user?.id ?? null,
    destination: req.destination
      ? { country: req.destination.country, region: req.destination.region ?? null }
      : null,
    shippingRateId: req.shippingRateId,
    discountCode: req.discountCode,
  });
}

/**
 * Remember a checkout that has an email address, for abandoned-checkout
 * reminders. The write runs after the response so it never slows the quote.
 */
function trackCheckout(
  user: CurrentUser | null,
  guestCheckoutId: string | undefined,
  email: string,
  lines: CartLine[],
  currency: string,
  discountCode: string | null | undefined,
) {
  const code = discountCode ? normalizeCode(discountCode) : null;
  after(() =>
    recordCheckout({
      userId: user?.id ?? null,
      guestCheckoutId: user ? null : (guestCheckoutId ?? null),
      email,
      lines,
      currency,
      discountCode: code || null,
    }),
  );
}

export type PlaceOrderActionResult =
  | { ok: true; redirectUrl: string }
  | { ok: false; message: string; errors?: FieldErrors; checkout?: CheckoutQuote };

export async function placeOrderAction(input: unknown): Promise<PlaceOrderActionResult> {
  const parsed = placeOrderSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: "Please check the highlighted fields.",
      errors: nestedFieldErrors(parsed.error),
    };
  }

  const [user, ctx, brand, headerList, cookieStore] = await Promise.all([
    getCurrentUser(),
    getRequestCurrency(),
    getBrand(),
    headers(),
    cookies(),
  ]);
  if (!user && !brand.features.guestCheckout) {
    return { ok: false, message: "Please sign in to check out." };
  }
  if (user && parsed.data.email !== user.email) {
    return { ok: false, message: "Use the email address of your account." };
  }
  if (
    !(await consume(
      rateLimitKey("checkout:ip", clientIp(headerList)),
      CHECKOUT_LIMITS.placeOrderPerIp,
    ))
  ) {
    return {
      ok: false,
      message: "Too many checkout attempts. Please wait a few minutes and try again.",
    };
  }

  const result = await placeOrder({
    data: parsed.data,
    lines: await cartLines(user, parsed.data.guestLines),
    user,
    ctx,
    previousOrderToken: cookieStore.get(PENDING_ORDER_COOKIE)?.value ?? null,
  });
  if (!result.ok) return result;

  cookieStore.set(PENDING_ORDER_COOKIE, result.orderToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24,
  });
  return { ok: true, redirectUrl: result.redirectUrl };
}

/**
 * The shopper came back from the payment page without paying: cancel that
 * order so its stock is released and they can check out again.
 */
export async function returnFromPaymentAction(token: unknown): Promise<void> {
  if (typeof token !== "string" || token.length < 20 || token.length > 100) return;
  await abandonUnpaidOrder(token);
  const cookieStore = await cookies();
  if (cookieStore.get(PENDING_ORDER_COOKIE)?.value === token) {
    cookieStore.delete(PENDING_ORDER_COOKIE);
  }
}

/** Errors keyed "shippingAddress.city", so each address field can show its own. */
function nestedFieldErrors(error: z.ZodError): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "form";
    out[key] ??= issue.message;
  }
  return out;
}

export type RestoreCartActionResult =
  | { status: "guest"; lines: CartLine[]; checkoutId: string }
  | { status: "saved" | "sign-in" | "other-account" | "invalid" };

/** The link in an abandoned-checkout reminder: bring the cart back. */
export async function restoreCartAction(token: unknown): Promise<RestoreCartActionResult> {
  if (typeof token !== "string" || !/^[\w-]{20,64}$/.test(token)) return { status: "invalid" };
  const user = await getCurrentUser();
  const result = await restoreCart(token, user?.id ?? null);
  if (result.status !== "guest") return result;
  // The browser keeps updating the same snapshot, so a purchase marks it recovered.
  return { status: "guest", lines: result.lines, checkoutId: result.guestCheckoutId };
}
