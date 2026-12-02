import { Section, Text } from "react-email";

import type { RenderedEmailCopy } from "@/lib/email/templates";

import { EmailButton, EmailHeading, EmailLayout, EmailMuted, EmailRichText } from "./layout";
import { OrderItems, type OrderEmailData } from "./order-summary";
import type { EmailBrand } from "./theme";

export function AbandonedCart({
  brand,
  url,
  items,
  subtotal,
  copy,
}: {
  brand: EmailBrand;
  copy: RenderedEmailCopy;
  /** Restores the cart and opens checkout. */
  url: string;
  items: OrderEmailData["items"];
  subtotal: string;
}) {
  return (
    <EmailLayout brand={brand} preview={copy.preheader}>
      <EmailHeading brand={brand}>{copy.heading}</EmailHeading>
      <EmailRichText brand={brand} html={copy.bodyHtml} />
      {/* OrderItems only reads `items`. */}
      <OrderItems brand={brand} order={{ items } as OrderEmailData} />
      <Section style={{ margin: "0 0 16px" }}>
        <Text style={{ fontSize: 14, margin: 0, textAlign: "right" }}>
          Subtotal: <strong>{subtotal}</strong>
        </Text>
      </Section>
      <EmailButton brand={brand} href={url}>
        Return to your cart
      </EmailButton>
      <EmailMuted brand={brand}>
        Prices and stock are checked again at checkout. If you&apos;ve already ordered, you can
        ignore this email. We only send one reminder.
      </EmailMuted>
    </EmailLayout>
  );
}
