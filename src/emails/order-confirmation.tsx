import { Section, Text } from "react-email";

import type { RenderedEmailCopy } from "@/lib/email/templates";

import { EmailButton, EmailHeading, EmailLayout, EmailMuted, EmailRichText } from "./layout";
import { AddressBlock, OrderItems, OrderTotals, type OrderEmailData } from "./order-summary";
import type { EmailBrand } from "./theme";

export function OrderConfirmation({
  brand,
  order,
  copy,
}: {
  brand: EmailBrand;
  order: OrderEmailData;
  copy: RenderedEmailCopy;
}) {
  return (
    <EmailLayout brand={brand} preview={copy.preheader}>
      <EmailHeading brand={brand}>{copy.heading}</EmailHeading>
      <EmailRichText brand={brand} html={copy.bodyHtml} />

      {order.paymentInstructions ? (
        <Section
          style={{
            backgroundColor: brand.colors.surface,
            borderRadius: 8,
            margin: "16px 0",
            padding: "12px 16px",
          }}
        >
          <Text style={{ fontSize: 14, fontWeight: 600, margin: "0 0 4px" }}>
            How to pay: {order.paymentMethod}
          </Text>
          <Text style={{ fontSize: 14, lineHeight: "20px", margin: 0, whiteSpace: "pre-line" }}>
            {order.paymentInstructions}
          </Text>
          <Text style={{ fontSize: 14, lineHeight: "20px", margin: "8px 0 0" }}>
            Please use {order.number} as the reference.
          </Text>
        </Section>
      ) : null}

      <OrderItems brand={brand} order={order} />
      <OrderTotals brand={brand} order={order} />
      <AddressBlock brand={brand} title="Shipping to" lines={order.shippingAddress} />

      <EmailButton brand={brand} href={order.url}>
        View your order
      </EmailButton>
      <EmailMuted brand={brand}>
        Questions? Just reply to this email and mention order {order.number}.
      </EmailMuted>
    </EmailLayout>
  );
}
