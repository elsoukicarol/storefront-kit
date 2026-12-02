/**
 * Detects hardcoded brand values in UI code. Rebranding must only require
 * editing brand.config.ts (or admin settings), so components may not contain:
 *   - raw colors (hex, rgb(), hsl(), oklch(), …)
 *   - Tailwind palette colors (bg-red-500, text-zinc-900, …) or arbitrary
 *     color values (bg-[#123456]); use semantic tokens (bg-primary) instead
 *   - brand strings from brand.config.ts or the example brands (store name,
 *     tagline, contact email/phone)
 *
 * Opt out for a single line with a trailing `brand-literal-ok` comment and a
 * reason, e.g. a third-party logo's required color.
 */

export type Violation = { file: string; line: number; rule: string; match: string };

const TAILWIND_PALETTE =
  "slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose";
const COLOR_UTILITIES =
  "bg|text|border|ring|outline|fill|stroke|from|via|to|decoration|divide|shadow|accent|caret|placeholder|ring-offset|border-[trblxy]";

const RULES: { rule: string; pattern: RegExp }[] = [
  {
    rule: "hex-color",
    pattern: /(?<![\w&])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})\b/g,
  },
  { rule: "css-color-function", pattern: /\b(?:rgba?|hsla?|oklch|oklab|lab|lch|hwb)\(\s*[\d.]/g },
  {
    rule: "tailwind-palette-color",
    pattern: new RegExp(
      `\\b(?:${COLOR_UTILITIES})-(?:${TAILWIND_PALETTE})-(?:50|[1-9]00|950)\\b|\\b(?:${COLOR_UTILITIES})-(?:black|white)\\b`,
      "g",
    ),
  },
  {
    rule: "tailwind-arbitrary-color",
    pattern: new RegExp(`\\b(?:${COLOR_UTILITIES})-\\[(?:#|rgb|hsl|oklch)`, "g"),
  },
];

const OPT_OUT = "brand-literal-ok";

export function findViolations(
  file: string,
  source: string,
  brandStrings: readonly string[],
): Violation[] {
  const violations: Violation[] = [];
  const lines = source.split("\n");
  const needles = brandStrings.map((s) => s.trim()).filter((s) => s.length >= 4);

  lines.forEach((text, index) => {
    if (text.includes(OPT_OUT)) return;
    const line = index + 1;
    for (const { rule, pattern } of RULES) {
      for (const match of text.matchAll(pattern)) {
        violations.push({ file, line, rule, match: match[0] });
      }
    }
    const lower = text.toLowerCase();
    for (const needle of needles) {
      if (lower.includes(needle.toLowerCase())) {
        violations.push({ file, line, rule: "brand-string", match: needle });
      }
    }
  });

  return violations;
}

/** Strings that identify a specific brand and must never appear in UI code. */
export function brandStringsFrom(config: {
  name: string;
  tagline: string;
  contact: { email: string; phone?: string };
}): string[] {
  return [config.name, config.tagline, config.contact.email, config.contact.phone ?? ""];
}
