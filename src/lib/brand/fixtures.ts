import type { BrandConfigInput } from "./schema";

/** A valid brand used by unit tests (deliberately not the shipped brand). */
export const testBrand: BrandConfigInput = {
  name: "Test Store",
  tagline: "Things for testing.",
  logo: { default: "/brand/logo.svg" },
  favicon: "/brand/mark.svg",
  colors: {
    primary: "#112233",
    secondary: "#EEEEEE",
    accent: "#ff6600",
    background: "#ffffff",
    foreground: "#111111",
    muted: "#f4f4f4",
    destructive: "#cc0000",
  },
  fonts: { heading: "lora", body: "inter" },
  radius: 0.5,
  currency: { base: "EUR", locale: "de-DE" },
  contact: { email: "test@example.com" },
  social: {},
  seo: {
    titleTemplate: "%s | Test",
    defaultTitle: "Test Store",
    description: "A store for tests.",
  },
  announcement: { enabled: false, text: "" },
  features: { reviews: true, wishlist: true, coupons: true, guestCheckout: true },
  payments: {
    stripe: { enabled: true },
    cashOnDelivery: { enabled: false },
    bankTransfer: { enabled: false },
  },
};
