import type { OrderAddress } from "@/lib/account/schemas";

import type { PAYMENT_METHOD_LABEL } from "./format";

/** What an order page shows about an order. Built by the server (toOrderDetails). */
export type OrderDetailsData = {
  currency: string;
  paymentMethod: keyof typeof PAYMENT_METHOD_LABEL;
  pricesIncludeTax: boolean;
  subtotalCents: number;
  discountCents: number;
  shippingCents: number;
  taxCents: number;
  totalCents: number;
  shippingMethodName: string | null;
  shippingAddress: OrderAddress | null;
  billingAddress: OrderAddress | null;
  items: {
    id: string;
    productTitle: string;
    variantTitle: string | null;
    imageUrl: string | null;
    quantity: number;
    unitPriceCents: number;
    totalCents: number;
    refundedQuantity: number;
    /** Set when the product can still be visited. */
    href: string | null;
  }[];
  discounts: { code: string | null; title: string; type: string; amountCents: number }[];
  refunds: { id: string; amountCents: number; createdAt: Date }[];
};
