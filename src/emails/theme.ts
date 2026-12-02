import { mix, readableOn } from "@/lib/brand/color";
import type { BrandConfig } from "@/lib/brand/schema";

/** What every email template needs to know about the store. Plain data, no DB. */
export type EmailBrand = {
  name: string;
  siteUrl: string;
  /** Absolute URL of a raster logo, or null to show the store name as text (SVG doesn't work in most mail clients). */
  logoUrl: string | null;
  logoAlt: string;
  contactEmail: string;
  colors: {
    primary: string;
    primaryForeground: string;
    background: string;
    foreground: string;
    mutedForeground: string;
    border: string;
    surface: string;
  };
};

export function toEmailBrand(brand: BrandConfig, siteUrl: string): EmailBrand {
  const { colors } = brand;
  const logo = brand.logo.default;
  const absoluteLogo = logo.startsWith("/") ? new URL(logo, siteUrl).toString() : logo;
  return {
    name: brand.name,
    siteUrl,
    logoUrl: /\.svg($|\?)/i.test(logo) ? null : absoluteLogo,
    logoAlt: brand.logo.alt ?? brand.name,
    contactEmail: brand.contact.email,
    colors: {
      primary: colors.primary,
      primaryForeground: readableOn(colors.primary, colors.background, colors.foreground),
      background: colors.background,
      foreground: colors.foreground,
      mutedForeground: readableOn(
        colors.background,
        mix(colors.foreground, colors.background, 0.7),
        colors.foreground,
      ),
      border: mix(colors.foreground, colors.background, 0.12),
      surface: colors.muted,
    },
  };
}
