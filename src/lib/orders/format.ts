import { countryName, regionName } from "@/lib/account/countries";
import type { OrderAddress } from "@/lib/account/schemas";

export const PAYMENT_METHOD_LABEL = {
  STRIPE: "Card / online payment",
  CASH_ON_DELIVERY: "Cash on delivery",
  BANK_TRANSFER: "Bank transfer",
  MANUAL: "Manual payment",
} as const;

/** "#1042" (the prefix is a store setting). */
export function formatOrderNumber(number: number, prefix: string): string {
  return `${prefix}${number}`;
}

/** An address as display lines, e.g. for emails. */
export function addressLines(address: OrderAddress, locale: string): string[] {
  const region = regionName(address.country, address.region) ?? address.region;
  return [
    `${address.firstName} ${address.lastName}`,
    address.company,
    address.line1,
    address.line2,
    [address.city, region, address.postalCode].filter(Boolean).join(", "),
    countryName(address.country, locale),
    address.phone,
  ].filter((line): line is string => !!line);
}
