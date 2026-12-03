/**
 * Example brand: "Juniper & Jolt", a loud, playful store.
 *
 * Try it: `npm run brand:init -- --example bold` (copies this file to the repo root
 * and these logos to public/brand/). Compared with the demo: saturated colors,
 * geometric type, very round corners, pounds with UK formatting, a promo bar and
 * social links.
 */
import { defineBrand } from "../../src/lib/brand/schema";

export default defineBrand({
  name: "Juniper & Jolt",
  tagline: "Bright things for bold days.",
  logo: {
    default: "/brand/logo.svg",
    inverse: "/brand/logo-inverse.svg",
    mark: "/brand/mark.svg",
    alt: "Juniper & Jolt",
  },
  favicon: "/brand/mark.svg",
  colors: {
    primary: "#5b21b6",
    secondary: "#fde68a",
    accent: "#db2777",
    background: "#fffbf5",
    foreground: "#1e1b2e",
    muted: "#f6f0ff",
    destructive: "#b91c1c",
  },
  fonts: { heading: "space-grotesk", body: "dm-sans" },
  radius: 1.25,
  currency: { base: "GBP", locale: "en-GB" },
  contact: {
    email: "hello@juniperjolt.example",
    phone: "+44 20 7946 0000",
    address: "Unit 4, Example Yard, London E8 1AA",
  },
  social: {
    instagram: "https://instagram.com/juniperjolt.example",
    tiktok: "https://tiktok.com/@juniperjolt.example",
  },
  seo: {
    titleTemplate: "%s · Juniper & Jolt",
    defaultTitle: "Juniper & Jolt: bright things for bold days",
    description: "Colourful homeware, gifts and everyday kit. Free UK delivery over £50.",
  },
  announcement: {
    enabled: true,
    text: "Free UK delivery on orders over £50 ⚡",
    href: "/collections/all",
  },
  features: { reviews: true, wishlist: true, coupons: true, guestCheckout: true },
  payments: {
    stripe: { enabled: true },
    cashOnDelivery: { enabled: false },
    bankTransfer: { enabled: false },
  },
});
