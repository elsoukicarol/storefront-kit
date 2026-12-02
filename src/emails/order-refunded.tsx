import { EmailButton, EmailHeading, EmailLayout, EmailMuted, EmailText } from "./layout";
import type { OrderEmailData } from "./order-summary";
import type { EmailBrand } from "./theme";

export function orderRefundedSubject(order: Pick<OrderEmailData, "number">) {
  return `Refund for order ${order.number}`;
}

export function OrderRefunded({
  brand,
  order,
  amount,
  full,
  reason,
  online,
}: {
  brand: EmailBrand;
  order: Pick<OrderEmailData, "number" | "url">;
  /** Formatted, e.g. "$12.50". */
  amount: string;
  full: boolean;
  reason: string | null;
  /** Refunded to the card / wallet used (vs. returned another way). */
  online: boolean;
}) {
  return (
    <EmailLayout brand={brand} preview={`We've refunded ${amount} for order ${order.number}.`}>
      <EmailHeading brand={brand}>{`We've refunded ${amount}`}</EmailHeading>
      <EmailText brand={brand}>
        {full ? "Order" : "Part of order"} <strong>{order.number}</strong> has been refunded.{" "}
        {online
          ? "The money goes back to the payment method you used. Depending on your bank it can take 5–10 business days to show up."
          : "We'll return the money the same way you paid."}
      </EmailText>
      {reason ? <EmailText brand={brand}>Note from us: {reason}</EmailText> : null}
      <EmailButton brand={brand} href={order.url}>
        View your order
      </EmailButton>
      <EmailMuted brand={brand}>
        Questions? Just reply to this email and mention order {order.number}.
      </EmailMuted>
    </EmailLayout>
  );
}
