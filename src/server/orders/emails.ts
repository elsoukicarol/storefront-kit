import "server-only";

import { orderAddressSchema } from "@/lib/account/schemas";
import { formatMoney } from "@/lib/money/money";
import { addressLines, formatOrderNumber, PAYMENT_METHOD_LABEL } from "@/lib/orders/format";
import { NewOrderAlert, newOrderAlertSubject } from "@/emails/new-order-alert";
import { OrderConfirmation, orderConfirmationSubject } from "@/emails/order-confirmation";
import type { OrderEmailData } from "@/emails/order-summary";
import { db } from "@/server/db";
import { env } from "@/server/env";
import { getEmailBrand, sendEmail } from "@/server/email/send";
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

    const sent = await sendEmail({
      to: order.email,
      subject: orderConfirmationSubject(emailBrand, data),
      react: OrderConfirmation({
        brand: emailBrand,
        order: data,
        name: order.customer?.name ?? null,
      }),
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
