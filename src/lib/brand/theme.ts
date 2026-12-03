import { mix, readableOn, readableTint } from "./color";

/** The strongest primary tint text sits on (`bg-primary/10`), with a little margin. */
const PRIMARY_TINT = 0.12;
import { fontCssVariable } from "./fonts";
import type { BrandConfig } from "./schema";

/**
 * Turn a brand into the CSS custom properties that Tailwind/shadcn tokens read
 * (see `src/app/globals.css`). Components only ever use semantic classes like
 * `bg-primary` / `text-muted-foreground`, so changing these variables rebrands
 * the whole UI, including the admin's live preview.
 */
export function brandToCssVariables(brand: BrandConfig): Record<`--${string}`, string> {
  const { colors } = brand;
  const light = colors.background;
  const dark = colors.foreground;
  const on = (bg: string) => readableOn(bg, light, dark);

  return {
    "--background": colors.background,
    "--foreground": colors.foreground,
    "--card": colors.background,
    "--card-foreground": colors.foreground,
    "--popover": colors.background,
    "--popover-foreground": colors.foreground,
    "--primary": colors.primary,
    "--primary-foreground": on(colors.primary),
    // Brand colors as text on the page (links, "In stock", "Only 2 left"): darkened or
    // lightened only as far as WCAG AA needs. Fills and buttons keep the exact color.
    // Primary text also sits on a faint primary tint (`bg-primary/10`, active filter
    // chips), which is harder to read on than the page, so it's checked against that.
    "--primary-text": readableTint(
      colors.primary,
      mix(colors.primary, colors.background, PRIMARY_TINT),
      colors.foreground,
    ),
    "--secondary": colors.secondary,
    "--secondary-foreground": on(colors.secondary),
    "--accent": colors.accent,
    "--accent-foreground": on(colors.accent),
    "--accent-text": readableTint(colors.accent, colors.background, colors.foreground),
    "--muted": colors.muted,
    "--muted-foreground": readableOn(colors.muted, mix(dark, light, 0.7), dark),
    "--destructive": colors.destructive,
    "--destructive-foreground": on(colors.destructive),
    "--border": mix(dark, light, 0.14),
    "--input": mix(dark, light, 0.2),
    "--ring": colors.primary,
    "--radius": `${brand.radius}rem`,
    "--brand-font-heading": `var(${fontCssVariable(brand.fonts.heading)})`,
    "--brand-font-body": `var(${fontCssVariable(brand.fonts.body)})`,
  };
}

/**
 * Serialize variables into a CSS rule. Every value comes from a validated
 * brand (hex colors, numbers, known font keys), so it is safe to inline in a
 * <style> tag; the guard below makes that guarantee explicit.
 */
export function cssVariablesToCss(variables: Record<string, string>, selector = ":root"): string {
  const declarations = Object.entries(variables).map(([name, value]) => {
    if (!/^--[a-z0-9-]+$/.test(name) || /[<>{};]/.test(value)) {
      throw new Error(`Unsafe CSS variable: ${name}`);
    }
    return `${name}:${value};`;
  });
  return `${selector}{${declarations.join("")}}`;
}
