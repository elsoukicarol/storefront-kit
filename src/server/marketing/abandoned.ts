import "server-only";

import { randomBytes } from "node:crypto";

import type { Prisma } from "@/generated/prisma/client";
import { AbandonedCart } from "@/emails/abandoned-cart";
import { mergeCarts, type CartLine } from "@/lib/cart/cart";
import { formatMoney } from "@/lib/money/money";
import { buildCartView, saveCartLines, getSavedCartLines } from "@/server/cart/cart";
import { getCurrencies } from "@/server/currency";
import { db } from "@/server/db";
import { getEmailBrand, sendEmail } from "@/server/email/send";
import { emailCopyFor } from "@/server/email/templates";
import { env } from "@/server/env";

/**
 * Abandoned checkouts.
 *
 * A checkout counts once the shopper has given an email address. Signed-in
 * shoppers' carts are already in the database; for guests (whose cart lives in
 * the browser) a snapshot cart with no user is kept under a random id the
 * browser generates and sends with each checkout quote. When an order is confirmed, matching carts get
 * `recoveredOrderId`; the rest, idle past the delay, can get one reminder email
 * with a link that restores the cart.
 */

type Tx = Prisma.TransactionClient;

/** No reminders for checkouts older than this: the moment has passed. */
const MAX_REMINDER_AGE_HOURS = 7 * 24;
/** Guest snapshots are deleted after this long without activity. */
const GUEST_SNAPSHOT_TTL_DAYS = 90;

function sameLines(a: readonly CartLine[], b: readonly CartLine[]) {
  const key = (lines: readonly CartLine[]) =>
    lines
      .map((l) => `${l.variantId}:${l.quantity}`)
      .sort()
      .join(",");
  return key(a) === key(b);
}

/** Record (or update) the checkout this shopper is in. Never throws. */
export async function recordCheckout(input: {
  userId: string | null;
  guestCheckoutId: string | null;
  email: string;
  lines: readonly CartLine[];
  currency: string;
  discountCode: string | null;
}): Promise<void> {
  try {
    if (input.lines.length === 0) return;
    const now = new Date();
    const details = {
      email: input.email,
      currency: input.currency,
      discountCode: input.discountCode,
    };
    // A cart that already became an order starts a new checkout.
    const restart = { checkoutStartedAt: now, abandonedEmailSentAt: null, recoveredOrderId: null };

    if (input.userId) {
      const cart = await db.cart.findUnique({
        where: { userId: input.userId },
        select: {
          id: true,
          email: true,
          currency: true,
          discountCode: true,
          checkoutStartedAt: true,
          recoveredOrderId: true,
        },
      });
      if (!cart) return;
      const fresh = !cart.checkoutStartedAt || cart.recoveredOrderId !== null;
      const unchanged =
        cart.email === details.email &&
        cart.currency === details.currency &&
        cart.discountCode === details.discountCode;
      if (!fresh && unchanged) return;
      await db.cart.update({
        where: { id: cart.id },
        data: { ...details, ...(fresh ? restart : {}) },
      });
      return;
    }

    const id = input.guestCheckoutId;
    if (!id) return;
    const existing = await db.cart.findUnique({
      where: { id },
      select: {
        userId: true,
        email: true,
        currency: true,
        discountCode: true,
        recoveredOrderId: true,
        items: { select: { variantId: true, quantity: true } },
      },
    });
    if (existing?.userId) return; // a signed-in user's cart id: not ours to touch
    const fresh = !existing || existing.recoveredOrderId !== null;
    if (
      existing &&
      !fresh &&
      existing.email === details.email &&
      existing.currency === details.currency &&
      existing.discountCode === details.discountCode &&
      sameLines(existing.items, input.lines)
    ) {
      return;
    }
    // Guest lines come from the browser: keep only variants that exist.
    const known = await db.productVariant.findMany({
      where: { id: { in: input.lines.map((l) => l.variantId) } },
      select: { id: true },
    });
    const knownIds = new Set(known.map((v) => v.id));
    const lines = input.lines.filter((l) => knownIds.has(l.variantId));
    if (lines.length === 0) return;

    await db.$transaction(async (tx) => {
      await tx.cart.upsert({
        where: { id },
        create: { id, ...details, ...restart },
        update: { ...details, ...(fresh ? restart : {}) },
      });
      await tx.cartItem.deleteMany({ where: { cartId: id } });
      await tx.cartItem.createMany({
        data: lines.map((l) => ({ cartId: id, variantId: l.variantId, quantity: l.quantity })),
      });
    });
  } catch (error) {
    console.error("[abandoned] couldn't record checkout", error);
  }
}

/**
 * An order was confirmed: the shopper's open checkouts (their own cart, and
 * guest snapshots under the same email) are done. Runs in the confirming transaction.
 */
export async function markCheckoutsConverted(
  tx: Tx,
  order: { id: string; userId: string | null; email: string },
): Promise<void> {
  const owners: Prisma.CartWhereInput[] = [
    { userId: null, email: { equals: order.email, mode: "insensitive" } },
  ];
  if (order.userId) owners.push({ userId: order.userId });
  await tx.cart.updateMany({
    where: { recoveredOrderId: null, checkoutStartedAt: { not: null }, OR: owners },
    data: { recoveredOrderId: order.id },
  });
}

// ───────────────────────── Reminder emails ─────────────────────────

export type ReminderResult = "sent" | "skipped" | "failed";

/**
 * Send the one reminder a checkout can get. The cart is claimed first (stamped
 * as sent), so two runs can never email the same shopper twice.
 */
export async function sendCartReminder(cartId: string): Promise<ReminderResult> {
  const token = randomBytes(24).toString("base64url");
  const claimed = await db.cart.updateMany({
    where: {
      id: cartId,
      email: { not: null },
      checkoutStartedAt: { not: null },
      abandonedEmailSentAt: null,
      recoveredOrderId: null,
      OR: [{ userId: null }, { user: { isActive: true } }],
    },
    data: { abandonedEmailSentAt: new Date() },
  });
  if (claimed.count === 0) return "skipped";

  const cart = await db.cart.findUniqueOrThrow({
    where: { id: cartId },
    select: {
      email: true,
      currency: true,
      recoveryToken: true,
      user: { select: { name: true } },
      items: { select: { variantId: true, quantity: true }, orderBy: { id: "asc" } },
    },
  });
  const currencies = await getCurrencies();
  const ctx = currencies.find((c) => c.code === cart.currency) ?? currencies[0]!;
  const { view } = await buildCartView(cart.items, ctx);
  const lines = view.lines.filter((l) => l.issue !== "unavailable" && l.issue !== "soldOut");
  if (lines.length === 0) return "skipped"; // nothing left to buy; stays stamped

  const recoveryToken = cart.recoveryToken ?? token;
  if (!cart.recoveryToken) {
    await db.cart.update({ where: { id: cartId }, data: { recoveryToken } });
  }
  const siteUrl = env().NEXT_PUBLIC_SITE_URL;
  const money = (cents: number) => formatMoney(cents, view.currency.code, view.currency.locale);
  const brand = await getEmailBrand();
  const absolute = (url: string) => (url.startsWith("/") ? new URL(url, siteUrl).toString() : url);
  const subtotal = money(lines.reduce((sum, l) => sum + l.lineTotalCents, 0));
  const copy = (await emailCopyFor("ABANDONED_CART", {
    store: brand.name,
    name: cart.user?.name || "there",
    subtotal,
  }))!;
  const sent = await sendEmail({
    to: cart.email!,
    subject: copy.subject,
    react: AbandonedCart({
      brand,
      copy,
      url: new URL(`/cart/recover/${recoveryToken}`, siteUrl).toString(),
      items: lines.map((l) => ({
        title: l.title,
        variantTitle: l.variantTitle,
        quantity: l.quantity,
        total: money(l.lineTotalCents),
        imageUrl: l.image && !/\.svg($|\?)/i.test(l.image.url) ? absolute(l.image.url) : null,
      })),
      subtotal,
    }),
  });
  if (!sent) {
    // Let the next run try again.
    await db.cart.update({ where: { id: cartId }, data: { abandonedEmailSentAt: null } });
    return "failed";
  }
  return "sent";
}

/** Carts idle long enough for a reminder, oldest first. */
function dueWhere(delayHours: number, now: Date): Prisma.CartWhereInput {
  return {
    email: { not: null },
    checkoutStartedAt: { not: null },
    abandonedEmailSentAt: null,
    recoveredOrderId: null,
    items: { some: {} },
    updatedAt: {
      lt: new Date(now.getTime() - delayHours * 3_600_000),
      gt: new Date(now.getTime() - MAX_REMINDER_AGE_HOURS * 3_600_000),
    },
  };
}

/**
 * The scheduled job: send due reminders (when turned on) and delete old guest
 * snapshots. Returns what it did.
 */
export async function runAbandonedCheckoutJob(limit = 50) {
  const now = new Date();
  const settings = await db.storeSettings.findUnique({
    where: { id: 1 },
    select: { abandonedCartEmailEnabled: true, abandonedCartDelayHours: true },
  });
  const result = { sent: 0, skipped: 0, failed: 0, deleted: 0 };
  if (settings?.abandonedCartEmailEnabled) {
    const due = await db.cart.findMany({
      where: dueWhere(settings.abandonedCartDelayHours, now),
      orderBy: { updatedAt: "asc" },
      take: limit,
      select: { id: true },
    });
    for (const cart of due) result[await sendCartReminder(cart.id)]++;
  }
  const { count } = await db.cart.deleteMany({
    where: {
      userId: null,
      updatedAt: { lt: new Date(now.getTime() - GUEST_SNAPSHOT_TTL_DAYS * 86_400_000) },
    },
  });
  result.deleted = count;
  return result;
}

// ───────────────────────── Restoring a cart ─────────────────────────

export type RestoreResult =
  | { status: "guest"; lines: CartLine[]; guestCheckoutId: string }
  | { status: "saved" }
  | { status: "sign-in" }
  | { status: "other-account" }
  | { status: "invalid" };

/** What the "restore your cart" link should do for this visitor. */
export async function restoreCart(
  token: string,
  currentUserId: string | null,
): Promise<RestoreResult> {
  const cart = await db.cart.findUnique({
    where: { recoveryToken: token },
    select: {
      id: true,
      userId: true,
      items: { select: { variantId: true, quantity: true }, orderBy: { id: "asc" } },
    },
  });
  if (!cart || cart.items.length === 0) return { status: "invalid" };
  if (cart.userId) {
    if (!currentUserId) return { status: "sign-in" };
    return cart.userId === currentUserId ? { status: "saved" } : { status: "other-account" };
  }
  if (currentUserId) {
    // Signed in now: move the guest cart into the account.
    const saved = await getSavedCartLines(currentUserId);
    await saveCartLines(currentUserId, saved, mergeCarts(saved, cart.items));
    return { status: "saved" };
  }
  return { status: "guest", lines: cart.items, guestCheckoutId: cart.id };
}
