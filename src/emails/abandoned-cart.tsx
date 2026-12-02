import { Section, Text } from "react-email";

import { EmailButton, EmailHeading, EmailLayout, EmailMuted, EmailText } from "./layout";
import { OrderItems, type OrderEmailData } from "./order-summary";
import type { EmailBrand } from "./theme";

export function abandonedCartSubject(brand: EmailBrand) {
  return `You left something in your ${brand.name} cart`;
}

export function AbandonedCart({
  brand,
  name,
  url,
  items,
  subtotal,
}: {
  brand: EmailBrand;
  name: string | null;
  /** Restores the cart and opens checkout. */
  url: string;
  items: OrderEmailData["items"];
  subtotal: string;
}) {
  return (
    <EmailLayout brand={brand} preview="Your cart is saved. Pick up where you left off.">
      <EmailHeading
        brand={brand}
      >{`Still thinking it over${name ? `, ${name}` : ""}?`}</EmailHeading>
      <EmailText brand={brand}>
        You started a checkout at {brand.name} but didn&apos;t finish. We saved your cart, so you
        can pick up right where you left off.
      </EmailText>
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
