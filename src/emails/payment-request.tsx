import { EmailButton, EmailHeading, EmailLayout, EmailMuted, EmailText } from "./layout";
import { OrderItems, OrderTotals, type OrderEmailData } from "./order-summary";
import type { EmailBrand } from "./theme";

export function paymentRequestSubject(brand: EmailBrand, order: Pick<OrderEmailData, "number">) {
  return `Complete your ${brand.name} order ${order.number}`;
}

export function PaymentRequest({
  brand,
  order,
  payUrl,
  expires,
  name,
}: {
  brand: EmailBrand;
  order: OrderEmailData;
  payUrl: string;
  /** Formatted date the link stops working. */
  expires: string;
  name: string | null;
}) {
  return (
    <EmailLayout brand={brand} preview={`Your order ${order.number} is ready to pay.`}>
      <EmailHeading brand={brand}>{`Your order is ready${name ? `, ${name}` : ""}`}</EmailHeading>
      <EmailText brand={brand}>
        We&apos;ve put together order <strong>{order.number}</strong> for you. Pay securely online
        to confirm it.
      </EmailText>
      <EmailButton brand={brand} href={payUrl}>
        {`Pay ${order.total}`}
      </EmailButton>
      <OrderItems brand={brand} order={order} />
      <OrderTotals brand={brand} order={order} />
      <EmailMuted brand={brand}>
        This link works until {expires}. If it has expired, reply to this email and we&apos;ll send
        a new one.
      </EmailMuted>
    </EmailLayout>
  );
}
