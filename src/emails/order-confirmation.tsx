import { Section, Text } from "react-email";

import { EmailButton, EmailHeading, EmailLayout, EmailMuted, EmailText } from "./layout";
import { AddressBlock, OrderItems, OrderTotals, type OrderEmailData } from "./order-summary";
import type { EmailBrand } from "./theme";

export function orderConfirmationSubject(brand: EmailBrand, order: OrderEmailData) {
  return `Order ${order.number} confirmed – thank you for shopping with ${brand.name}`;
}

export function OrderConfirmation({
  brand,
  order,
  name,
}: {
  brand: EmailBrand;
  order: OrderEmailData;
  name: string | null;
}) {
  return (
    <EmailLayout brand={brand} preview={`We've received your order ${order.number}.`}>
      <EmailHeading
        brand={brand}
      >{`Thanks for your order${name ? `, ${name}` : ""}!`}</EmailHeading>
      <EmailText brand={brand}>
        We&apos;ve received order <strong>{order.number}</strong> and we&apos;re getting it ready.
        We&apos;ll email you again when it ships.
      </EmailText>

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
