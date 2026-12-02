import "server-only";

import { orderAddressSchema } from "@/lib/account/schemas";
import { formatMoney } from "@/lib/money/money";
import { addressLines, formatOrderNumber, PAYMENT_METHOD_LABEL } from "@/lib/orders/format";
import { NewOrderAlert, newOrderAlertSubject } from "@/emails/new-order-alert";
import { OrderConfirmation } from "@/emails/order-confirmation";
import { OrderRefunded, refundTiming } from "@/emails/order-refunded";
import { OrderShipped } from "@/emails/order-shipped";
import { PaymentRequest, paymentRequestSubject } from "@/emails/payment-request";
import type { OrderEmailData } from "@/emails/order-summary";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { getEmailBrand, sendEmail } from "@/server/email/send";
import { emailCopyFor } from "@/server/email/templates";
import { getBrand } from "@/server/settings/brand";

async function loadOrderEmail(orderId: string) {
  const [order, settings, brand] = await Promise.all([
    db.order.findUnique({
      where: { id: orderId },
      include: {
        items: { orderBy: { id: "asc" } },
        discounts: true,
        customer: { select: { name: true } },
      },
    }),
    db.storeSettings.findUnique({
      where: { id: 1 },
      select: { orderNumberPrefix: true, alertEmail: true, alertOnNewOrder: true },
    }),
    getBrand(),
  ]);
  if (!order) return null;

  const locale = brand.currency.locale;
  const money = (cents: number) => formatMoney(cents, order.currency, locale);
  const siteUrl = env().NEXT_PUBLIC_SITE_URL;
  const absolute = (url: string | null) =>
    url ? (url.startsWith("/") ? new URL(url, siteUrl).toString() : url) : null;
  const shippingAddress = orderAddressSchema.safeParse(order.shippingAddress);
  const number = formatOrderNumber(order.number, settings?.orderNumberPrefix ?? "#");
  const awaitingPayment =
    order.paymentStatus === "AWAITING" &&
    (order.paymentMethod === "BANK_TRANSFER" || order.paymentMethod === "CASH_ON_DELIVERY");
  const instructions = awaitingPayment
    ? ((
        await db.paymentMethodSetting.findUnique({
          where: { method: order.paymentMethod },
          select: { instructions: true },
        })
      )?.instructions ?? null)
    : null;

  const data: OrderEmailData = {
    number,
    url: new URL(`/order/${order.accessToken}`, siteUrl).toString(),
    placedAt: new Intl.DateTimeFormat(locale, { dateStyle: "long" }).format(
      order.placedAt ?? order.createdAt,
    ),
    items: order.items.map((item) => ({
      title: item.productTitle,
      variantTitle: item.variantTitle,
      quantity: item.quantity,
      total: money(item.unitPriceCents * item.quantity),
      // Most mail clients can't show SVG.
      imageUrl:
        item.imageUrl && !/\.svg($|\?)/i.test(item.imageUrl) ? absolute(item.imageUrl) : null,
    })),
    subtotal: money(order.subtotalCents),
    discounts: order.discounts.map((d) => ({
      label:
        d.type === "FREE_SHIPPING"
          ? `Free shipping${d.code ? ` (${d.code})` : ""}`
          : `Discount${d.code ? ` (${d.code})` : `: ${d.title}`}`,
      amount: `−${money(d.amountCents)}`,
    })),
    shipping: {
      label: `Shipping${order.shippingMethodName ? ` (${order.shippingMethodName})` : ""}`,
      amount: order.shippingCents === 0 ? "Free" : money(order.shippingCents),
    },
    tax:
      order.taxCents > 0
        ? { label: order.pricesIncludeTax ? "Includes tax" : "Tax", amount: money(order.taxCents) }
        : null,
    total: money(order.totalCents),
    shippingAddress: shippingAddress.success ? addressLines(shippingAddress.data, locale) : [],
    paymentMethod: PAYMENT_METHOD_LABEL[order.paymentMethod],
    paymentInstructions: instructions,
    customerEmail: order.email,
    customerNote: order.customerNote,
  };
  return { order, data, settings, brand };
}

/**
 * Order confirmation to the customer and the new-order alert to the store.
 * Called once per order, after it is placed (paid online, or placed with an
 * offline payment method). Never throws.
 */
export async function sendNewOrderEmails(orderId: string): Promise<void> {
  try {
    const loaded = await loadOrderEmail(orderId);
    if (!loaded) return;
    const { order, data, settings, brand } = loaded;
    const emailBrand = await getEmailBrand();
    // Order confirmations can't be turned off.
    const copy = (await emailCopyFor("ORDER_CONFIRMATION", {
      store: brand.name,
      name: order.customer?.name || "there",
      order: data.number,
      total: data.total,
    }))!;

    const sent = await sendEmail({
      to: order.email,
      subject: copy.subject,
      react: OrderConfirmation({ brand: emailBrand, order: data, copy }),
    });
    await db.orderEvent.create({
      data: {
        orderId,
        type: sent ? "EMAIL_SENT" : "EMAIL_FAILED",
        message: sent
          ? `Order confirmation sent to ${order.email}.`
          : `Couldn't send the order confirmation to ${order.email}.`,
      },
    });

    if (settings?.alertOnNewOrder ?? true) {
      const to = settings?.alertEmail ?? brand.contact.email;
      await sendEmail({
        to,
        subject: newOrderAlertSubject(data),
        react: NewOrderAlert({
          brand: emailBrand,
          order: data,
          adminUrl: new URL("/admin", env().NEXT_PUBLIC_SITE_URL).toString(),
        }),
      });
    }
  } catch (error) {
    console.error(`[orders] failed to send emails for order ${orderId}`, error);
  }
}

async function logEmail(orderId: string, sent: boolean, what: string, to: string) {
  await db.orderEvent.create({
    data: {
      orderId,
      type: sent ? "EMAIL_SENT" : "EMAIL_FAILED",
      message: sent
        ? `${what} sent to ${to}.`
        : `Couldn't send the ${what.toLowerCase()} to ${to}.`,
    },
  });
}

/** "Your order is on its way", with the tracking link. Never throws. */
export async function sendShippedEmail(orderId: string, shipmentId: string): Promise<void> {
  try {
    const [loaded, shipment] = await Promise.all([
      loadOrderEmail(orderId),
      db.shipment.findUnique({ where: { id: shipmentId } }),
    ]);
    if (!loaded || !shipment) return;
    const { order, data, brand } = loaded;
    const copy = await emailCopyFor("SHIPPING_CONFIRMATION", {
      store: brand.name,
      name: order.customer?.name || "there",
      order: data.number,
      carrier: shipment.carrier,
      tracking_number: shipment.trackingNumber,
    });
    if (!copy) return; // turned off in Content → Email templates
    const sent = await sendEmail({
      to: order.email,
      subject: copy.subject,
      react: OrderShipped({
        copy,
        brand: await getEmailBrand(),
        order: data,
        shipment: {
          carrier: shipment.carrier,
          trackingNumber: shipment.trackingNumber,
          trackingUrl: shipment.trackingUrl,
        },
      }),
    });
    await logEmail(orderId, sent, "Shipping confirmation", order.email);
  } catch (error) {
    console.error(`[orders] failed to send the shipping email for order ${orderId}`, error);
  }
}

/** Tells the customer about a refund. Never throws. */
export async function sendRefundEmail(orderId: string, refundId: string): Promise<void> {
  try {
    const [loaded, refund] = await Promise.all([
      loadOrderEmail(orderId),
      db.refund.findUnique({ where: { id: refundId } }),
    ]);
    if (!loaded || !refund) return;
    const { order, data, brand } = loaded;
    const copy = await emailCopyFor("REFUND", {
      store: brand.name,
      name: order.customer?.name || "there",
      order: data.number,
      amount: formatMoney(refund.amountCents, order.currency, brand.currency.locale),
      refund_timing: refundTiming(!!refund.stripeRefundId),
    });
    if (!copy) return; // turned off in Content → Email templates
    const sent = await sendEmail({
      to: order.email,
      subject: copy.subject,
      react: OrderRefunded({
        brand: await getEmailBrand(),
        order: data,
        reason: refund.reason,
        copy,
      }),
    });
    await logEmail(orderId, sent, "Refund email", order.email);
  } catch (error) {
    console.error(`[orders] failed to send the refund email for order ${orderId}`, error);
  }
}

/** The payment link for a manual order. Returns whether it was sent. */
export async function sendPaymentRequestEmail(orderId: string, expiresAt: Date): Promise<boolean> {
  try {
    const loaded = await loadOrderEmail(orderId);
    if (!loaded?.order.paymentLinkUrl) return false;
    const { order, data, brand } = loaded;
    const emailBrand = await getEmailBrand();
    const sent = await sendEmail({
      to: order.email,
      subject: paymentRequestSubject(emailBrand, data),
      react: PaymentRequest({
        brand: emailBrand,
        order: data,
        payUrl: new URL(`/order/${order.accessToken}/pay`, env().NEXT_PUBLIC_SITE_URL).toString(),
        expires: new Intl.DateTimeFormat(brand.currency.locale, {
          dateStyle: "medium",
          timeStyle: "short",
        }).format(expiresAt),
        name: order.customer?.name ?? null,
      }),
    });
    await logEmail(orderId, sent, "Payment link", order.email);
    return sent;
  } catch (error) {
    console.error(`[orders] failed to send the payment link for order ${orderId}`, error);
    return false;
  }
}
