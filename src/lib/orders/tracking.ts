/**
 * Shipment tracking: common carriers build their tracking link from the
 * number; anything else can use a link pasted by staff. Pure.
 */
import { z } from "zod";

export const CARRIERS = [
  { id: "ups", name: "UPS", url: "https://www.ups.com/track?tracknum={n}" },
  { id: "usps", name: "USPS", url: "https://tools.usps.com/go/TrackConfirmAction?tLabels={n}" },
  { id: "fedex", name: "FedEx", url: "https://www.fedex.com/fedextrack/?trknbr={n}" },
  {
    id: "dhl",
    name: "DHL",
    url: "https://www.dhl.com/global-en/home/tracking/tracking-express.html?submit=1&tracking-id={n}",
  },
  {
    id: "royal-mail",
    name: "Royal Mail",
    url: "https://www.royalmail.com/track-your-item#/tracking-results/{n}",
  },
  {
    id: "canada-post",
    name: "Canada Post",
    url: "https://www.canadapost-postescanada.ca/track-reperage/en#/search?searchFor={n}",
  },
  {
    id: "australia-post",
    name: "Australia Post",
    url: "https://auspost.com.au/mypost/track/details/{n}",
  },
  { id: "other", name: "Other", url: null },
] as const;

export type CarrierId = (typeof CARRIERS)[number]["id"];

const httpsUrl = z
  .url({ protocol: /^https$/, error: "Enter a link that starts with https://" })
  .max(500);

export const shipmentInputSchema = z
  .object({
    orderId: z.string().min(1),
    carrier: z.enum(CARRIERS.map((c) => c.id) as [CarrierId, ...CarrierId[]]),
    /** The carrier's name when "other". */
    carrierName: z.string().trim().max(60).optional(),
    trackingNumber: z
      .string()
      .trim()
      .min(1, "Enter the tracking number.")
      .max(100)
      .regex(/^[A-Za-z0-9 \-]+$/, "Use only letters, numbers, spaces and dashes."),
    trackingUrl: z
      .string()
      .trim()
      .transform((v) => v || null)
      .pipe(httpsUrl.nullable()),
    notify: z.boolean(),
  })
  .superRefine((input, ctx) => {
    if (input.carrier === "other" && !input.carrierName) {
      ctx.addIssue({ code: "custom", path: ["carrierName"], message: "Enter the carrier's name." });
    }
  });
export type ShipmentInput = z.output<typeof shipmentInputSchema>;

export function carrierName(input: Pick<ShipmentInput, "carrier" | "carrierName">): string {
  if (input.carrier === "other") return input.carrierName ?? "Other";
  return CARRIERS.find((c) => c.id === input.carrier)!.name;
}

/** A pasted link wins; otherwise the carrier's own tracking page, when we know it. */
export function trackingUrl(
  input: Pick<ShipmentInput, "carrier" | "trackingNumber" | "trackingUrl">,
): string | null {
  if (input.trackingUrl) return input.trackingUrl;
  const template = CARRIERS.find((c) => c.id === input.carrier)?.url;
  return template ? template.replace("{n}", encodeURIComponent(input.trackingNumber.trim())) : null;
}
