import { countryName, regionName } from "@/lib/account/countries";
import type { OrderAddress } from "@/lib/account/schemas";

/** Postal address block, formatted the same way everywhere (account, orders). */
export function AddressLines({ address, locale }: { address: OrderAddress; locale: string }) {
  const region = regionName(address.country, address.region);
  return (
    <address className="text-sm leading-relaxed not-italic">
      <span className="font-medium">
        {address.firstName} {address.lastName}
      </span>
      {address.company && (
        <>
          <br />
          {address.company}
        </>
      )}
      <br />
      {address.line1}
      {address.line2 && (
        <>
          <br />
          {address.line2}
        </>
      )}
      <br />
      {[address.city, region, address.postalCode].filter(Boolean).join(", ")}
      <br />
      {countryName(address.country, locale)}
      {address.phone && (
        <>
          <br />
          <span className="text-muted-foreground">{address.phone}</span>
        </>
      )}
    </address>
  );
}
