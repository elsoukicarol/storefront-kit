/**
 * Pure helpers behind `npm run brand:init`: starting styles, turning answers into a
 * brand config, writing it as TypeScript, and simple text logos. No I/O here, so it
 * can be unit tested; scripts/brand-init.ts does the prompting and file writing.
 */
import { format } from "prettier";

import { readableOn } from "../../src/lib/brand/color";
import { contrastWarnings } from "../../src/lib/brand/overrides";
import { FONT_KEYS, FONT_LABELS, type FontKey } from "../../src/lib/brand/fonts";
import {
  brandSchema,
  colorsSchema,
  type BrandConfig,
  type BrandConfigInput,
} from "../../src/lib/brand/schema";

type Colors = BrandConfig["colors"];

/** Starting points: the questions only ask for name, primary and accent on top of these. */
export const STYLES = {
  classic: {
    label: "Classic: warm neutrals, serif headings, soft corners",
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
  },
  minimal: {
    label: "Minimal: black and white, one sans-serif, square corners",
    colors: {
      primary: "#111111",
      secondary: "#f2f2f2",
      accent: "#555555",
      background: "#ffffff",
      foreground: "#111111",
      muted: "#f5f5f5",
      destructive: "#c62828",
    },
    fonts: { heading: "geist", body: "geist" },
    radius: 0,
  },
  bold: {
    label: "Bold: saturated colors, geometric type, round corners",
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
    radius: 1,
  },
} as const satisfies Record<
  string,
  { label: string; colors: Colors; fonts: { heading: FontKey; body: FontKey }; radius: number }
>;

export type StyleKey = keyof typeof STYLES;

export type BrandAnswers = {
  name: string;
  tagline: string;
  style: StyleKey;
  primary?: string;
  accent?: string;
  headingFont?: FontKey;
  bodyFont?: FontKey;
  radius?: number;
  currency: string;
  locale: string;
  email: string;
  /** Logo paths; defaults to the files `brandLogos` generates. */
  logo?: BrandConfigInput["logo"];
};

export const DEFAULT_LOGO = {
  default: "/brand/logo.svg",
  inverse: "/brand/logo-inverse.svg",
  mark: "/brand/mark.svg",
} as const;

/** Answers → a complete brand config (not yet validated). */
export function buildBrand(a: BrandAnswers): BrandConfigInput {
  const style = STYLES[a.style];
  const name = a.name.trim();
  const tagline = a.tagline.trim();
  return {
    name,
    tagline,
    logo: a.logo ?? { ...DEFAULT_LOGO, alt: name },
    favicon: a.logo?.mark ?? DEFAULT_LOGO.mark,
    colors: {
      ...style.colors,
      ...(a.primary ? { primary: a.primary.toLowerCase() } : {}),
      ...(a.accent ? { accent: a.accent.toLowerCase() } : {}),
    },
    fonts: {
      heading: a.headingFont ?? style.fonts.heading,
      body: a.bodyFont ?? style.fonts.body,
    },
    radius: a.radius ?? style.radius,
    currency: { base: a.currency.toUpperCase(), locale: a.locale },
    contact: { email: a.email.trim() },
    social: {},
    seo: {
      titleTemplate: `%s | ${name}`,
      defaultTitle: tagline ? `${name}: ${lowerFirst(tagline).replace(/\.$/, "")}` : name,
      description: tagline || `Shop online at ${name}.`,
    },
    announcement: { enabled: false, text: "" },
    features: { reviews: true, wishlist: true, coupons: true, guestCheckout: true },
    payments: {
      stripe: { enabled: true },
      cashOnDelivery: { enabled: false, instructions: "Pay in cash when your order arrives." },
      bankTransfer: {
        enabled: false,
        instructions:
          "Transfer the total to the account shown and include your order number as the reference.",
      },
    },
  };
}

function lowerFirst(text: string) {
  // Keep acronyms and names ("UK-made", "Portland's") as they are.
  return /^[A-Z][a-z]/.test(text) ? text[0]!.toLowerCase() + text.slice(1) : text;
}

/** Validate a config; returns readable problems instead of throwing. */
export function checkBrand(
  config: BrandConfigInput,
): { ok: true } | { ok: false; problems: string[] } {
  const parsed = brandSchema.safeParse(config);
  if (parsed.success) return { ok: true };
  return {
    ok: false,
    problems: parsed.error.issues.map((i) => `${i.path.join(".") || "brand"}: ${i.message}`),
  };
}

/** Color pairs that would be hard to read, worded for the terminal. */
export function colorWarnings(colors: BrandConfigInput["colors"]): string[] {
  const parsed = colorsSchema.safeParse(colors);
  if (!parsed.success) return [];
  return contrastWarnings(parsed.data).map((w) => `${w.pair}: contrast ${w.ratio}:1`);
}

export const isHexColor = (value: string) => /^#[0-9a-fA-F]{6}$/.test(value);

export function isLocale(value: string) {
  try {
    return Intl.NumberFormat.supportedLocalesOf(value).length > 0;
  } catch {
    return false;
  }
}

export function isCurrency(value: string) {
  if (!/^[A-Za-z]{3}$/.test(value)) return false;
  try {
    new Intl.NumberFormat("en", { style: "currency", currency: value.toUpperCase() });
    return true;
  } catch {
    return false;
  }
}

export const FONT_CHOICES = FONT_KEYS.map((key) => ({ key, ...FONT_LABELS[key] }));

/**
 * The config as a `brand.config.ts` source file, formatted with the repo's Prettier
 * settings. `importPath` points at the schema from where the file will live.
 */
export async function renderBrandConfig(
  config: BrandConfigInput,
  importPath = "./src/lib/brand/schema",
): Promise<string> {
  const source = `/**
 * Brand configuration: the one file a developer edits to rebrand the store.
 * Generated by \`npm run brand:init\`; edit freely.
 *
 * - Validated at startup by \`brandSchema\` (src/lib/brand/schema.ts).
 * - Store owners can override most of these values from Admin → Settings → Brand;
 *   those overrides are stored in the database and win over this file.
 * - Put logos and images in /public/brand/.
 */
import { defineBrand } from ${JSON.stringify(importPath)};

export default defineBrand(${toTs(config)});
`;
  return format(source, { parser: "typescript", printWidth: 100 });
}

/** A JS object literal with unquoted keys where possible. Values are JSON-safe. */
function toTs(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(toTs).join(", ")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value).filter(([, v]) => v !== undefined);
    return `{${entries
      .map(([k, v]) => `${/^[A-Za-z_$][\w$]*$/.test(k) ? k : JSON.stringify(k)}: ${toTs(v)}`)
      .join(", ")}}`;
  }
  return JSON.stringify(value);
}

const escapeXml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (c) => `&${{ "&": "amp", "<": "lt", ">": "gt", '"': "quot", "'": "apos" }[c]};`,
  );

/**
 * Simple text logos so a new store doesn't show the demo's: a wordmark for light and
 * dark backgrounds and a square mark with the first letter. SVG text can't use the
 * site's web fonts (logos load as images), so they use a system font of the same kind.
 */
export function brandLogos(
  config: BrandConfig,
): Record<"logo.svg" | "logo-inverse.svg" | "mark.svg", string> {
  const serif = FONT_LABELS[config.fonts.heading].category === "serif";
  const family = serif
    ? "Georgia, 'Times New Roman', serif"
    : "'Helvetica Neue', Arial, sans-serif";
  const name = escapeXml(config.name);
  // Rough text width for the viewBox: ~0.6em per character at 22px.
  const width = Math.max(80, Math.ceil(config.name.length * 22 * 0.6) + 8);
  const wordmark = (fill: string) =>
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="40" viewBox="0 0 ${width} 40" role="img" aria-label="${name}">
  <text x="0" y="28" font-family="${family}" font-size="22" font-weight="600" fill="${fill}">${name}</text>
</svg>
`;
  const initial = escapeXml(([...config.name.trim()][0] ?? "?").toUpperCase());
  const rx = Math.round(Math.min(config.radius, 1) * 16);
  const { primary, background } = config.colors;
  // The letter must read on the brand color: the same choice the theme makes for buttons.
  const letter = readableOn(primary, background, config.colors.foreground);
  const mark = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64" viewBox="0 0 64 64" role="img" aria-label="${name}">
  <rect width="64" height="64" rx="${rx}" fill="${primary}"/>
  <text x="32" y="44" text-anchor="middle" font-family="${family}" font-size="34" font-weight="700" fill="${letter}">${initial}</text>
</svg>
`;
  return {
    "logo.svg": wordmark(config.colors.foreground),
    "logo-inverse.svg": wordmark(config.colors.background),
    "mark.svg": mark,
  };
}
