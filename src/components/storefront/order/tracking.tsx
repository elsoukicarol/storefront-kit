import { ExternalLinkIcon } from "lucide-react";

export type TrackingShipment = {
  id: string;
  carrier: string;
  trackingNumber: string;
  trackingUrl: string | null;
  shippedAt: Date;
};

/** The parcels of an order with their tracking links (account and guest order pages). */
export function OrderTracking({
  shipments,
  locale,
}: {
  shipments: readonly TrackingShipment[];
  locale: string;
}) {
  if (shipments.length === 0) return null;
  const dateFormat = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  return (
    <section aria-labelledby="tracking-heading" className="rounded-lg border p-4">
      <h2 id="tracking-heading" className="mb-3 font-semibold">
        Tracking
      </h2>
      <ul className="space-y-2 text-sm">
        {shipments.map((s) => (
          <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-medium">{s.carrier}</span>
            {s.trackingUrl ? (
              <a
                href={s.trackingUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 underline underline-offset-4"
              >
                {s.trackingNumber}
                <ExternalLinkIcon className="size-3.5" aria-hidden />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            ) : (
              <span className="font-mono">{s.trackingNumber}</span>
            )}
            <span className="text-muted-foreground">shipped {dateFormat.format(s.shippedAt)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
