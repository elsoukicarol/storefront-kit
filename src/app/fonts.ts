import {
  DM_Sans,
  Fraunces,
  Geist,
  Inter,
  Libre_Baskerville,
  Lora,
  Manrope,
  Playfair_Display,
  Poppins,
  Space_Grotesk,
} from "next/font/google";

import type { FontKey } from "@/lib/brand/fonts";

// One loader per entry in FONT_KEYS (src/lib/brand/fonts.ts). `preload: false`
// means browsers only download the fonts the active brand actually uses.
// next/font requires each loader call to be a module-level const with literal options.
const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
  preload: false,
});
const geist = Geist({
  subsets: ["latin"],
  variable: "--font-geist",
  display: "swap",
  preload: false,
});
const manrope = Manrope({
  subsets: ["latin"],
  variable: "--font-manrope",
  display: "swap",
  preload: false,
});
const dmSans = DM_Sans({
  subsets: ["latin"],
  variable: "--font-dm-sans",
  display: "swap",
  preload: false,
});
const poppins = Poppins({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-poppins",
  display: "swap",
  preload: false,
});
const spaceGrotesk = Space_Grotesk({
  subsets: ["latin"],
  variable: "--font-space-grotesk",
  display: "swap",
  preload: false,
});
const lora = Lora({ subsets: ["latin"], variable: "--font-lora", display: "swap", preload: false });
const playfairDisplay = Playfair_Display({
  subsets: ["latin"],
  variable: "--font-playfair-display",
  display: "swap",
  preload: false,
});
const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
  preload: false,
});
const libreBaskerville = Libre_Baskerville({
  subsets: ["latin"],
  weight: ["400", "700"],
  variable: "--font-libre-baskerville",
  display: "swap",
  preload: false,
});

const fontsByKey: Record<FontKey, { variable: string }> = {
  inter,
  geist,
  manrope,
  "dm-sans": dmSans,
  poppins,
  "space-grotesk": spaceGrotesk,
  lora,
  "playfair-display": playfairDisplay,
  fraunces,
  "libre-baskerville": libreBaskerville,
};

/** Class names that define every font's CSS variable (put on <html>). */
export const fontVariableClassNames = Object.values(fontsByKey)
  .map((font) => font.variable)
  .join(" ");
