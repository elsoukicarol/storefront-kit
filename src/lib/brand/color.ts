/**
 * Small, dependency-free color helpers (WCAG 2.x relative luminance / contrast).
 * Used to derive readable foreground colors from the brand palette and to warn
 * owners in the admin when a palette fails WCAG AA.
 */

export type Rgb = { r: number; g: number; b: number };

export function hexToRgb(hex: string): Rgb {
  const match = /^#?([0-9a-f]{6})$/i.exec(hex);
  if (!match) throw new Error(`Invalid hex color: ${hex}`);
  const value = Number.parseInt(match[1]!, 16);
  return { r: (value >> 16) & 0xff, g: (value >> 8) & 0xff, b: value & 0xff };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const channel = (n: number) =>
    Math.round(Math.min(255, Math.max(0, n)))
      .toString(16)
      .padStart(2, "0");
  return `#${channel(r)}${channel(g)}${channel(b)}`;
}

function linearize(channel: number): number {
  const c = channel / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

export function relativeLuminance(hex: string): number {
  const { r, g, b } = hexToRgb(hex);
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

/** WCAG contrast ratio between two colors, from 1 to 21. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [light, dark] = la > lb ? [la, lb] : [lb, la];
  return (light + 0.05) / (dark + 0.05);
}

/** Mix `a` into `b`; weight 1 = all `a`, 0 = all `b`. */
export function mix(a: string, b: string, weight: number): string {
  const ca = hexToRgb(a);
  const cb = hexToRgb(b);
  return rgbToHex({
    r: ca.r * weight + cb.r * (1 - weight),
    g: ca.g * weight + cb.g * (1 - weight),
    b: ca.b * weight + cb.b * (1 - weight),
  });
}

/**
 * Pick the most readable text color for `background`, preferring the brand's
 * own light/dark colors and falling back to pure white/black when neither of
 * them reaches WCAG AA (4.5:1).
 */
export function readableOn(background: string, light: string, dark: string): string {
  const candidates = [light, dark, "#ffffff", "#000000"];
  const AA = 4.5;
  const brandPick = [light, dark].find((c) => contrastRatio(c, background) >= AA);
  if (brandPick) return brandPick;
  return candidates.reduce((best, c) =>
    contrastRatio(c, background) > contrastRatio(best, background) ? c : best,
  );
}

/**
 * `color` adjusted just enough to read as text on `background` (at least `min`:1),
 * by mixing it toward `toward` (the brand's text color). An already-readable color
 * comes back unchanged, so brand-colored links keep the brand color when they can.
 */
export function readableTint(color: string, background: string, toward: string, min = 4.5): string {
  if (contrastRatio(color, background) >= min) return color;
  if (contrastRatio(toward, background) < min) return readableOn(background, toward, toward);
  // Contrast rises monotonically as we mix toward `toward`: find the smallest step.
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    if (contrastRatio(mix(toward, color, mid), background) >= min) hi = mid;
    else lo = mid;
  }
  return mix(toward, color, hi);
}
