/**
 * Curated font registry.
 *
 * `next/font` self-hosts fonts at build time, so a store can't load an arbitrary
 * font at runtime without calling a third-party CDN. Instead every font here is
 * bundled (with `preload: false`, so browsers only download the ones actually
 * used) and the brand config / admin settings pick from this list.
 *
 * To add a font: add a key here, then a matching loader in `src/app/fonts.ts`.
 */
export const FONT_KEYS = [
  "inter",
  "geist",
  "manrope",
  "dm-sans",
  "poppins",
  "space-grotesk",
  "lora",
  "playfair-display",
  "fraunces",
  "libre-baskerville",
] as const;

export type FontKey = (typeof FONT_KEYS)[number];

export const FONT_LABELS: Record<FontKey, { label: string; category: "sans" | "serif" }> = {
  inter: { label: "Inter", category: "sans" },
  geist: { label: "Geist", category: "sans" },
  manrope: { label: "Manrope", category: "sans" },
  "dm-sans": { label: "DM Sans", category: "sans" },
  poppins: { label: "Poppins", category: "sans" },
  "space-grotesk": { label: "Space Grotesk", category: "sans" },
  lora: { label: "Lora", category: "serif" },
  "playfair-display": { label: "Playfair Display", category: "serif" },
  fraunces: { label: "Fraunces", category: "serif" },
  "libre-baskerville": { label: "Libre Baskerville", category: "serif" },
};

/** CSS custom property that `next/font` defines for each font. */
export function fontCssVariable(key: FontKey): `--font-${FontKey}` {
  return `--font-${key}`;
}
