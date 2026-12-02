import { Section, Text } from "react-email";

import type { RenderedEmailCopy } from "@/lib/email/templates";

import { EmailButton, EmailHeading, EmailLayout, EmailMuted, EmailRichText } from "./layout";
import { AddressBlock, OrderItems, type OrderEmailData } from "./order-summary";
import type { EmailBrand } from "./theme";

export type ShipmentEmailData = {
  carrier: string;
  trackingNumber: string;
  trackingUrl: string | null;
};

export function OrderShipped({
  brand,
  order,
  shipment,
  copy,
}: {
  brand: EmailBrand;
  order: OrderEmailData;
  shipment: ShipmentEmailData;
  copy: RenderedEmailCopy;
}) {
  return (
    <EmailLayout brand={brand} preview={copy.preheader}>
      <EmailHeading brand={brand}>{copy.heading}</EmailHeading>
      <EmailRichText brand={brand} html={copy.bodyHtml} />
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
