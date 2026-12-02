import "server-only";

import {
  cartTotals,
  issueMessage,
  normalizeLines,
  reconcileLine,
  type CartLine,
  type LineIssue,
} from "@/lib/cart/cart";
import { resolvePrice, type CurrencyContext } from "@/lib/money/money";
import type { ImageData } from "@/server/catalog/types";
import { db } from "@/server/db";

/** Everything the cart UI shows. Serializable; prices are in the shopper's currency. */
export type CartViewLine = {
  variantId: string;
  productId: string;
  slug: string;
  title: string;
  /** Null for products without options. */
  variantTitle: string | null;
  image: ImageData | null;
  quantity: number;
  maxQuantity: number;
  unitPriceCents: number;
  compareAtPriceCents: number | null;
  lineTotalCents: number;
  issue: LineIssue;
};

export type CartView = {
  lines: CartViewLine[];
  itemCount: number;
  subtotalCents: number;
  currency: { code: string; locale: string };
  /** Things that changed since the shopper last looked (sold out, quantity lowered…). */
  notices: string[];
};

const variantSelect = {
  id: true,
  title: true,
  isDefault: true,
  stock: true,
  priceCents: true,
  compareAtPriceCents: true,
  prices: { select: { currency: true, priceCents: true, compareAtPriceCents: true } },
  image: { select: { alt: true, media: { select: { url: true, width: true, height: true } } } },
  product: {
    select: {
      id: true,
      slug: true,
      title: true,
      status: true,
      publishAt: true,
      allowBackorder: true,
      images: {
        orderBy: { position: "asc" as const },
        take: 1,
        select: { alt: true, media: { select: { url: true, width: true, height: true } } },
      },
    },
  },
} as const;

async function loadVariants(ids: string[]) {
  if (ids.length === 0) return new Map();
  const rows = await db.productVariant.findMany({
    where: { id: { in: ids } },
    select: variantSelect,
  });
  return new Map(rows.map((row) => [row.id, row]));
}

/**
 * Price and check a list of lines against the catalog as it is right now.
 * Returns the view plus the lines after reconciliation (quantities lowered to
 * what's in stock), which callers save back.
 */
export async function buildCartView(
  input: readonly CartLine[],
  ctx: CurrencyContext,
): Promise<{ view: CartView; lines: CartLine[] }> {
  const lines = normalizeLines(input);
  const variants = await loadVariants(lines.map((l) => l.variantId));
  const now = new Date();
  const viewLines: CartViewLine[] = [];
  const kept: CartLine[] = [];
  const notices: string[] = [];

  for (const line of lines) {
    const v = variants.get(line.variantId);
    if (!v) {
      // Deleted variant: nothing to show, drop it quietly.
      notices.push("An item in your cart is no longer available and was removed.");
      continue;
    }
    const purchasable =
      v.product.status === "ACTIVE" && (!v.product.publishAt || v.product.publishAt <= now);
    const { quantity, maxQuantity, issue } = reconcileLine(line, {
      purchasable,
      stock: v.stock,
      allowBackorder: v.product.allowBackorder,
    });
    const price = resolvePrice(v, ctx);
    const imageRow = v.image ?? v.product.images[0];
    const message = issueMessage(issue, v.product.title, quantity);
    if (message) notices.push(message);

    kept.push({ variantId: line.variantId, quantity });
    viewLines.push({
      variantId: v.id,
      productId: v.product.id,
      slug: v.product.slug,
      title: v.product.title,
      variantTitle: v.isDefault || v.title === "Default" ? null : v.title,
      image: imageRow
        ? {
            url: imageRow.media.url,
            alt: imageRow.alt ?? v.product.title,
            width: imageRow.media.width,
            height: imageRow.media.height,
          }
        : null,
      quantity,
      maxQuantity,
      unitPriceCents: price.priceCents,
      compareAtPriceCents: price.compareAtPriceCents,
      lineTotalCents: price.priceCents * quantity,
      issue,
    });
  }

  return {
    view: {
      lines: viewLines,
      ...cartTotals(viewLines),
      currency: { code: ctx.code, locale: ctx.locale },
      notices: [...new Set(notices)],
    },
    lines: kept,
  };
}

// ───────────────────────── Saved carts (signed-in users) ─────────────────────────

export async function getSavedCartLines(userId: string): Promise<CartLine[]> {
  const cart = await db.cart.findUnique({
    where: { userId },
    select: { items: { select: { variantId: true, quantity: true }, orderBy: { id: "asc" } } },
  });
  return cart?.items ?? [];
}

function sameLines(a: readonly CartLine[], b: readonly CartLine[]): boolean {
  return (
    a.length === b.length &&
    a.every((l, i) => l.variantId === b[i]!.variantId && l.quantity === b[i]!.quantity)
  );
}

/** Replace the user's saved cart with `lines` (no-op when nothing changed). */
export async function saveCartLines(
  userId: string,
  previous: readonly CartLine[],
  lines: readonly CartLine[],
): Promise<void> {
  if (sameLines(previous, lines)) return;
  await db.$transaction(async (tx) => {
    const cart = await tx.cart.upsert({
      where: { userId },
      create: { userId },
      update: {},
      select: { id: true },
    });
    await tx.cartItem.deleteMany({ where: { cartId: cart.id } });
    if (lines.length > 0) {
      await tx.cartItem.createMany({
        data: lines.map((l) => ({ cartId: cart.id, variantId: l.variantId, quantity: l.quantity })),
      });
    }
    await tx.cart.update({ where: { id: cart.id }, data: { updatedAt: new Date() } });
  });
}
