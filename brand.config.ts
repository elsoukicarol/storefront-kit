/**
 * Brand configuration: the one file a developer edits to rebrand the store.
 *
 * - Validated at startup by `brandSchema` (src/lib/brand/schema.ts): a typo
 *   fails loudly instead of rendering a broken store.
 * - Store owners can override most of these values from Admin → Settings;
 *   those overrides are stored in the database and win over this file.
 *   This file is the default and the fallback.
 * - Put logos and images in /public/brand/.
 */
import { defineBrand } from "./src/lib/brand/schema";

export default defineBrand({
  name: "Meridian Goods",
  tagline: "Thoughtfully made everyday essentials.",
  logo: {
    default: "/brand/logo.svg",
    inverse: "/brand/logo-inverse.svg",
    mark: "/brand/mark.svg",
    alt: "Meridian Goods",
  },
  favicon: "/brand/mark.svg",
  colors: {
    primary: "#1f4e3d",
    secondary: "#efe9df",
    accent: "#c4692f",
    background: "#fffdf9",
    foreground: "#1c1b19",
    muted: "#f3efe8",
    destructive: "#b42318",
  },
  fonts: { heading: "fraunces", body: "inter" },
  radius: 0.5,
  currency: { base: "USD", locale: "en-US" },
  contact: {
    email: "hello@example.com",
    phone: "+1 (555) 010-0199",
    address: "100 Example Street, Portland, OR 97201",
  },
  social: {},
  seo: {
    titleTemplate: "%s | Meridian Goods",
    defaultTitle: "Meridian Goods: thoughtfully made everyday essentials",
    description:
      "Shop durable, well-designed everyday essentials for home and travel. Free shipping on orders over $75.",
  },
  announcement: {
    enabled: true,
    text: "Free shipping on orders over $75",
    href: "/collections/all",
  },
  features: {
    reviews: true,
    wishlist: true,
    coupons: true,
    guestCheckout: true,
  },
  payments: {
    stripe: { enabled: true },
    cashOnDelivery: { enabled: false, instructions: "Pay in cash when your order arrives." },
    bankTransfer: {
      enabled: false,
      instructions:
        "Transfer the total to the account shown and include your order number as the reference.",
    },
  },
});
