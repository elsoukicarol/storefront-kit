import "server-only";

import { render } from "react-email";

import { AbandonedCart } from "@/emails/abandoned-cart";
import { OrderConfirmation } from "@/emails/order-confirmation";
import { OrderRefunded } from "@/emails/order-refunded";
import { OrderShipped } from "@/emails/order-shipped";
import type { OrderEmailData } from "@/emails/order-summary";
import type { EmailBrand } from "@/emails/theme";
import { diffFields } from "@/lib/audit/diff";
import {
  EMAIL_TEMPLATES,
  renderEmailCopy,
  sampleVars,
  type EditableEmailKey,
  type EmailCopy,
} from "@/lib/email/templates";
import { audit } from "@/server/audit/log";
import type { CurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { getEmailBrand, sendEmail } from "@/server/email/send";
import { getEmailTemplate } from "@/server/email/templates";

export async function listEmailTemplates() {
  const rows = await db.emailTemplate.findMany({
    select: { key: true, isEnabled: true, updatedAt: true },
  });
  const byKey = new Map(rows.map((r) => [r.key, r]));
  return (Object.keys(EMAIL_TEMPLATES) as EditableEmailKey[]).map((key) => {
    const row = byKey.get(key);
    return {
      key,
      ...EMAIL_TEMPLATES[key],
      customized: !!row,
      isEnabled: row ? row.isEnabled || !EMAIL_TEMPLATES[key].canDisable : true,
      updatedAt: row?.updatedAt ?? null,
    };
  });
}

export async function saveEmailTemplate(
  key: EditableEmailKey,
  input: EmailCopy & { isEnabled: boolean },
  actor: CurrentUser,
) {
  const data = {
    subject: input.subject,
    preheader: input.preheader || null,
    heading: input.heading,
    body: input.body,
    isEnabled: input.isEnabled || !EMAIL_TEMPLATES[key].canDisable,
  };
  await db.$transaction(async (tx) => {
    const before = await getEmailTemplate(key);
    await tx.emailTemplate.upsert({ where: { key }, create: { key, ...data }, update: data });
    const diff = diffFields({ ...before, preheader: before.preheader || null }, data, [
      "subject",
      "preheader",
      "heading",
      "body",
      "isEnabled",
    ]);
    await audit(
      actor,
      {
        action: "email-template.update",
        entityType: "email-template",
        entityId: key,
        summary: `Updated the ${EMAIL_TEMPLATES[key].label.toLowerCase()} email${diff ? ` (${Object.keys(diff).join(", ")})` : ""}`,
        diff,
      },
      tx,
    );
  });
}

export async function resetEmailTemplate(key: EditableEmailKey, actor: CurrentUser) {
  await db.$transaction(async (tx) => {
    await tx.emailTemplate.deleteMany({ where: { key } });
    await audit(
      actor,
      {
        action: "email-template.reset",
        entityType: "email-template",
        entityId: key,
        summary: `Reset the ${EMAIL_TEMPLATES[key].label.toLowerCase()} email to the default`,
      },
      tx,
    );
  });
}

function sampleOrder(brand: EmailBrand): OrderEmailData {
  return {
    number: "#1042",
    url: `${brand.siteUrl}/account`,
    placedAt: new Intl.DateTimeFormat("en", { dateStyle: "long" }).format(new Date()),
    items: [
      {
        title: "Linen Button Shirt",
        variantTitle: "M / Sand",
        quantity: 1,
        total: "$58.00",
        imageUrl: null,
      },
      { title: "Stoneware Mug", variantTitle: null, quantity: 2, total: "$28.00", imageUrl: null },
    ],
    subtotal: "$86.00",
    discounts: [],
    shipping: { label: "Shipping (Standard)", amount: "Free" },
    tax: null,
    total: "$86.00",
    shippingAddress: ["Jane Doe", "100 Example Street", "Portland, OR 97201", "United States"],
    paymentMethod: "Card",
    paymentInstructions: null,
    customerEmail: "jane@example.com",
    customerNote: null,
  };
}

/** The whole email as it would be sent, with sample order data. */
export async function renderEmailPreview(key: EditableEmailKey, copy: EmailCopy) {
  const brand = await getEmailBrand();
  const vars = { ...sampleVars(key), store: brand.name };
  const rendered = renderEmailCopy(copy, vars);
  const order = sampleOrder(brand);
  const element =
    key === "ORDER_CONFIRMATION" ? (
      <OrderConfirmation brand={brand} order={order} copy={rendered} />
    ) : key === "SHIPPING_CONFIRMATION" ? (
      <OrderShipped
        brand={brand}
        order={order}
        copy={rendered}
        shipment={{ carrier: "UPS", trackingNumber: "1Z999AA10123456784", trackingUrl: null }}
      />
    ) : key === "REFUND" ? (
      <OrderRefunded brand={brand} order={order} reason={null} copy={rendered} />
    ) : (
      <AbandonedCart
        brand={brand}
        copy={rendered}
        url={`${brand.siteUrl}/cart`}
        items={order.items}
        subtotal="$64.00"
      />
    );
  return { subject: rendered.subject, html: await render(element), element };
}

export async function sendTestEmail(key: EditableEmailKey, copy: EmailCopy, actor: CurrentUser) {
  const { subject, element } = await renderEmailPreview(key, copy);
  return sendEmail({ to: actor.email, subject: `[Test] ${subject}`, react: element });
}
