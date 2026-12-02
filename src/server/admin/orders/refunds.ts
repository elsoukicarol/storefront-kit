import "server-only";

import { formatMoney } from "@/lib/money/money";
import { checkRefund, type RefundInput } from "@/lib/orders/refunds";
import { paymentStatusAfterRefund, refundGoesThroughProvider } from "@/lib/orders/workflow";
import { UserFacingError } from "@/server/admin/action";
import { audit } from "@/server/audit/log";
import type { CurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { returnToStock } from "@/server/orders/stock";
import { providerFor, type RefundResult } from "@/server/providers/payments";
import { getBrand } from "@/server/settings/brand";

import { lockOrder } from "./workflow";

export type RefundOutcome = { refundId: string; amountCents: number; restocked: number };

/**
 * Refund an order, fully or partly, optionally putting the refunded items
 * back in stock.
 *
 * Online payments: (1) a PENDING refund is recorded while the order is
 * locked, so concurrent refunds can't add up to more than was paid; (2) the
 * provider is asked, outside any transaction, with the refund's id as the
 * idempotency key; (3) the result is applied. Offline payments (cash, bank
 * transfer, manual) are only recorded: staff return the money themselves.
 */
export async function refundOrder(input: RefundInput, actor: CurrentUser): Promise<RefundOutcome> {
  const prepared = await db.$transaction(async (tx) => {
    const order = await lockOrder(tx, input.orderId, "refund");
    const full = await tx.order.findUniqueOrThrow({
      where: { id: order.id },
      select: {
        shippingCents: true,
        taxCents: true,
        pricesIncludeTax: true,
        stripePaymentIntentId: true,
        items: {
          select: {
            id: true,
            variantId: true,
            quantity: true,
            refundedQuantity: true,
            totalCents: true,
            taxCents: true,
          },
        },
        // Refunds still in flight count as refunded until they settle.
        refunds: {
          where: { status: "PENDING" },
          select: { amountCents: true, items: { select: { orderItemId: true, quantity: true } } },
        },
      },
    });
    const inFlight = new Map<string, number>();
    for (const r of full.refunds) {
      for (const i of r.items)
        inFlight.set(i.orderItemId, (inFlight.get(i.orderItemId) ?? 0) + i.quantity);
    }
    const pendingCents = full.refunds.reduce((sum, r) => sum + r.amountCents, 0);
    const errors = checkRefund(
      {
        totalCents: order.totalCents,
        refundedCents: order.refundedCents + pendingCents,
        shippingCents: full.shippingCents,
        taxCents: full.taxCents,
        pricesIncludeTax: full.pricesIncludeTax,
        items: full.items.map((item) => ({
          ...item,
          refundedQuantity: item.refundedQuantity + (inFlight.get(item.id) ?? 0),
        })),
      },
      input,
    );
    if (errors) throw new UserFacingError(Object.values(errors)[0]!, errors);

    const online = refundGoesThroughProvider(order);
    if (online && !full.stripePaymentIntentId) {
      throw new UserFacingError(
        "This payment has no reference at the payment provider, so it can't be refunded from here. Refund it in your Stripe dashboard.",
      );
    }
    const refund = await tx.refund.create({
      data: {
        orderId: order.id,
        amountCents: input.amountCents,
        reason: input.reason,
        restock: input.restock,
        status: "PENDING",
        createdById: actor.id,
        items: {
          create: input.items.map((i) => ({ orderItemId: i.orderItemId, quantity: i.quantity })),
        },
      },
      select: { id: true },
    });
    const variants = new Map(full.items.map((i) => [i.id, i.variantId]));
    return {
      order,
      refundId: refund.id,
      online,
      paymentIntentId: full.stripePaymentIntentId,
      restock: new Map(
        input.items.flatMap((i) => {
          const variantId = variants.get(i.orderItemId);
          return variantId ? [[variantId, i.quantity] as const] : [];
        }),
      ),
    };
  });

  const { order, refundId } = prepared;
  const { currency } = await getBrand();
  const money = formatMoney(input.amountCents, order.currency, currency.locale);

  let result: RefundResult | null = null;
  if (prepared.online) {
    try {
      result = await providerFor(order.paymentProvider).refund({
        paymentIntentId: prepared.paymentIntentId!,
        amountCents: input.amountCents,
        refundId,
        orderId: order.id,
      });
    } catch (error) {
      console.error(`[refunds] provider refused refund ${refundId}`, error);
      result = { id: "", status: "failed" };
    }
    if (result.status === "failed") {
      await db.$transaction(async (tx) => {
        await tx.refund.update({ where: { id: refundId }, data: { status: "FAILED" } });
        await tx.orderEvent.create({
          data: {
            orderId: order.id,
            type: "REFUND_FAILED",
            message: `A refund of ${money} failed at the payment provider. Nothing was refunded.`,
            actorId: actor.id,
          },
        });
      });
      throw new UserFacingError(
        "The payment provider couldn't make this refund, so nothing was refunded. Check the payment in your Stripe dashboard and try again.",
      );
    }
  }

  return db.$transaction(async (tx) => {
    await lockOrder(tx, order.id, null);
    await tx.refund.update({
      where: { id: refundId },
      data: { status: "SUCCEEDED", stripeRefundId: result?.id || null },
    });
    for (const item of input.items) {
      await tx.orderItem.update({
        where: { id: item.orderItemId },
        data: { refundedQuantity: { increment: item.quantity } },
      });
    }
    // A provider webhook may already have counted this refund: never count it twice.
    const [current, settled] = await Promise.all([
      tx.order.findUniqueOrThrow({ where: { id: order.id }, select: { refundedCents: true } }),
      tx.refund.aggregate({
        where: { orderId: order.id, status: "SUCCEEDED" },
        _sum: { amountCents: true },
      }),
    ]);
    const refundedCents = Math.min(
      order.totalCents,
      Math.max(current.refundedCents, settled._sum.amountCents ?? 0),
    );
    const paymentStatus = paymentStatusAfterRefund(order.totalCents, refundedCents);
    await tx.order.update({ where: { id: order.id }, data: { refundedCents, paymentStatus } });

    const returned = input.restock
      ? await returnToStock(tx, order.id, prepared.restock, "REFUND_RESTOCK", actor.id)
      : [];
    const restocked = returned.reduce((sum, r) => sum + r.quantity, 0);

    await tx.orderEvent.create({
      data: {
        orderId: order.id,
        type: "REFUNDED",
        actorId: actor.id,
        message: [
          prepared.online
            ? `Refunded ${money} to the customer's payment method${result?.status === "pending" ? " (the provider is still processing it)" : ""}.`
            : `Recorded a refund of ${money} (paid back outside the store).`,
          input.reason ? `Reason: ${input.reason}.` : null,
          restocked > 0
            ? `${restocked} item${restocked === 1 ? "" : "s"} put back in stock.`
            : null,
        ]
          .filter(Boolean)
          .join(" "),
        data: { refundId, amountCents: input.amountCents },
      },
    });
    await audit(
      actor,
      {
        action: "order.refund",
        entityType: "order",
        entityId: order.id,
        summary: `Refunded ${money} on order ${order.number}${restocked ? ` and restocked ${restocked}` : ""}`,
        diff: {
          refundedCents: [order.refundedCents, refundedCents],
          paymentStatus: [order.paymentStatus, paymentStatus],
        },
      },
      tx,
    );
    return { refundId, amountCents: input.amountCents, restocked };
  });
}
