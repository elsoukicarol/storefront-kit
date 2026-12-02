import { Column, Img, Row, Section, Text } from "react-email";

import type { EmailBrand } from "./theme";

/** Plain data for order emails, prepared on the server (amounts already formatted). */
export type OrderEmailData = {
  number: string;
  url: string;
  placedAt: string;
  items: {
    title: string;
    variantTitle: string | null;
    quantity: number;
    total: string;
    imageUrl: string | null;
  }[];
  subtotal: string;
  discounts: { label: string; amount: string }[];
  shipping: { label: string; amount: string };
  tax: { label: string; amount: string } | null;
  total: string;
  shippingAddress: string[];
  paymentMethod: string;
  /** Bank details / cash-on-delivery note, when the customer still has to pay. */
  paymentInstructions: string | null;
  customerEmail: string;
  customerNote: string | null;
};

export function OrderItems({ brand, order }: { brand: EmailBrand; order: OrderEmailData }) {
  const muted = { color: brand.colors.mutedForeground, fontSize: 13, margin: 0 };
  return (
    <Section style={{ margin: "16px 0" }}>
      {order.items.map((item, i) => (
        <Row
          key={i}
          style={{ borderBottom: `1px solid ${brand.colors.border}`, padding: "10px 0" }}
        >
          <Column style={{ width: 56, verticalAlign: "top" }}>
            {item.imageUrl ? (
              <Img
                src={item.imageUrl}
                alt=""
                width={48}
                height={48}
                style={{ borderRadius: 6, objectFit: "cover" }}
              />
            ) : null}
          </Column>
          <Column style={{ verticalAlign: "top" }}>
            <Text style={{ fontSize: 14, fontWeight: 600, margin: 0 }}>{item.title}</Text>
            {item.variantTitle ? <Text style={muted}>{item.variantTitle}</Text> : null}
            <Text style={muted}>Qty {item.quantity}</Text>
          </Column>
          <Column style={{ textAlign: "right", verticalAlign: "top", width: 100 }}>
            <Text style={{ fontSize: 14, margin: 0 }}>{item.total}</Text>
          </Column>
        </Row>
      ))}
    </Section>
  );
}

export function OrderTotals({ brand, order }: { brand: EmailBrand; order: OrderEmailData }) {
  const row = (label: string, value: string, strong = false) => (
    <Row key={label}>
      <Column>
        <Text
          style={{
            color: strong ? brand.colors.foreground : brand.colors.mutedForeground,
            fontSize: strong ? 16 : 14,
            fontWeight: strong ? 700 : 400,
            margin: "4px 0",
          }}
        >
          {label}
        </Text>
      </Column>
      <Column style={{ textAlign: "right" }}>
        <Text
          style={{ fontSize: strong ? 16 : 14, fontWeight: strong ? 700 : 400, margin: "4px 0" }}
        >
          {value}
        </Text>
      </Column>
    </Row>
  );
  return (
    <Section>
      {row("Subtotal", order.subtotal)}
      {order.discounts.map((d) => row(d.label, d.amount))}
      {row(order.shipping.label, order.shipping.amount)}
      {order.tax ? row(order.tax.label, order.tax.amount) : null}
      {row("Total", order.total, true)}
    </Section>
  );
}

export function AddressBlock({
  brand,
  title,
  lines,
}: {
  brand: EmailBrand;
  title: string;
  lines: string[];
}) {
  return (
    <Section style={{ margin: "16px 0" }}>
      <Text style={{ fontSize: 14, fontWeight: 600, margin: "0 0 4px" }}>{title}</Text>
      {lines.map((line, i) => (
        <Text
          key={i}
          style={{
            color: brand.colors.mutedForeground,
            fontSize: 14,
            lineHeight: "20px",
            margin: 0,
          }}
        >
          {line}
        </Text>
      ))}
    </Section>
  );
}
