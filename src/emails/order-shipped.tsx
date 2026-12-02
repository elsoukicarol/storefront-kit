import { Section, Text } from "react-email";

import { EmailButton, EmailHeading, EmailLayout, EmailMuted, EmailText } from "./layout";
import { AddressBlock, OrderItems, type OrderEmailData } from "./order-summary";
import type { EmailBrand } from "./theme";

export type ShipmentEmailData = {
  carrier: string;
  trackingNumber: string;
  trackingUrl: string | null;
};

export function orderShippedSubject(order: Pick<OrderEmailData, "number">) {
  return `Your order ${order.number} is on its way`;
}

export function OrderShipped({
  brand,
  order,
  shipment,
  name,
}: {
  brand: EmailBrand;
  order: OrderEmailData;
  shipment: ShipmentEmailData;
  name: string | null;
}) {
  return (
    <EmailLayout
      brand={brand}
      preview={`Order ${order.number} has shipped with ${shipment.carrier}.`}
    >
      <EmailHeading
        brand={brand}
      >{`Good news${name ? `, ${name}` : ""}: it's on its way!`}</EmailHeading>
      <EmailText brand={brand}>
        Order <strong>{order.number}</strong> has shipped with {shipment.carrier}.
      </EmailText>
      <Section
        style={{
          backgroundColor: brand.colors.surface,
          borderRadius: 8,
          margin: "16px 0",
          padding: "12px 16px",
        }}
      >
        <Text style={{ fontSize: 14, margin: 0 }}>
          {shipment.carrier} tracking number: <strong>{shipment.trackingNumber}</strong>
        </Text>
      </Section>
      {shipment.trackingUrl ? (
        <EmailButton brand={brand} href={shipment.trackingUrl}>
          Track your package
        </EmailButton>
      ) : null}
      <OrderItems brand={brand} order={order} />
      <AddressBlock brand={brand} title="Shipping to" lines={order.shippingAddress} />
      <EmailMuted brand={brand}>
        Tracking can take a day to update after the carrier picks up your package.{" "}
        <a href={order.url}>View your order</a>.
      </EmailMuted>
    </EmailLayout>
  );
}
