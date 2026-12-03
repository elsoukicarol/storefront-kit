/**
 * Example brand: "Northline", a minimal monochrome store.
 *
 * Try it: `npm run brand:init -- --example minimal` (copies this file to the repo root
 * and these logos to public/brand/). Compared with the demo it changes every kind of
 * setting: palette, one sans-serif for everything, square corners, euros with Irish
 * formatting, no announcement bar, and reviews and wishlists switched off.
 */
import { defineBrand } from "../../src/lib/brand/schema";

export default defineBrand({
  name: "Northline",
  tagline: "Fewer, better things.",
  logo: {
    default: "/brand/logo.svg",
    inverse: "/brand/logo-inverse.svg",
    mark: "/brand/mark.svg",
    alt: "Northline",
  },
  favicon: "/brand/mark.svg",
  colors: {
    primary: "#111111",
    secondary: "#f2f2f2",
    accent: "#6b6b6b",
    background: "#ffffff",
    foreground: "#111111",
    muted: "#f5f5f5",
    destructive: "#c62828",
  },
  fonts: { heading: "geist", body: "geist" },
  radius: 0,
  currency: { base: "EUR", locale: "en-IE" },
  contact: {
    email: "studio@northline.example",
    address: "12 Example Quay, Dublin 2, Ireland",
  },
  social: { instagram: "https://instagram.com/northline.example" },
  seo: {
    titleTemplate: "%s — Northline",
    defaultTitle: "Northline: fewer, better things",
    description: "A small range of carefully chosen objects for everyday use.",
  },
  announcement: { enabled: false, text: "" },
  features: { reviews: false, wishlist: false, coupons: true, guestCheckout: true },
  payments: {
    stripe: { enabled: true },
    cashOnDelivery: { enabled: false },
    bankTransfer: {
      enabled: true,
      instructions: "Transfer the total by SEPA and include your order number as the reference.",
    },
  },
});
