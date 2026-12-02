import type { RenderedEmailCopy } from "@/lib/email/templates";

import {
  EmailButton,
  EmailHeading,
  EmailLayout,
  EmailMuted,
  EmailRichText,
  EmailText,
} from "./layout";
import type { OrderEmailData } from "./order-summary";
import type { EmailBrand } from "./theme";

/** The sentence for {{refund_timing}}. */
export function refundTiming(online: boolean): string {
  return online
    ? "The money goes back to the payment method you used. Depending on your bank it can take 5–10 business days to show up."
    : "We'll return the money the same way you paid.";
}

export function OrderRefunded({
  brand,
  order,
  reason,
  copy,
}: {
  brand: EmailBrand;
  order: Pick<OrderEmailData, "number" | "url">;
  reason: string | null;
  copy: RenderedEmailCopy;
}) {
  return (
    <EmailLayout brand={brand} preview={copy.preheader}>
      <EmailHeading brand={brand}>{copy.heading}</EmailHeading>
      <EmailRichText brand={brand} html={copy.bodyHtml} />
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
