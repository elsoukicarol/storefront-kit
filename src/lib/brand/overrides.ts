import { contrastRatio, readableOn } from "./color";
import { brandOverridesSchema, brandSchema, type BrandConfig, type BrandOverrides } from "./schema";

/**
 * What the admin's brand settings edit. Currency is left out on purpose: the
 * base currency is what costs and reports are recorded in, so it is a
 * developer setting (brand.config.ts), not a dropdown.
 */
export const EDITABLE_BRAND_KEYS = [
  "name",
  "tagline",
  "logo",
  "colors",
  "fonts",
  "radius",
  "contact",
  "social",
  "seo",
  "announcement",
  "features",
] as const satisfies readonly (keyof BrandOverrides)[];
export type EditableBrandKey = (typeof EDITABLE_BRAND_KEYS)[number];

export type BrandForm = Pick<BrandConfig, EditableBrandKey>;

export const brandFormSchema = brandSchema.pick({
  name: true,
  tagline: true,
  logo: true,
  colors: true,
  fonts: true,
  radius: true,
  contact: true,
  social: true,
  seo: true,
  announcement: true,
  features: true,
});

function same(a: unknown, b: unknown) {
  return JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
}

/** Empty optional strings mean "not set": dropped so `z.url()` and friends don't reject them. */
export function cleanBrandForm(form: BrandForm): BrandForm {
  const strip = <T extends Record<string, unknown>>(o: T): T =>
    Object.fromEntries(
      Object.entries(o).filter(([, v]) => !(typeof v === "string" && v.trim() === "")),
    ) as T;
  return {
    ...form,
    logo: strip(form.logo) as BrandForm["logo"],
    contact: strip(form.contact) as BrandForm["contact"],
    social: strip(form.social),
    seo: strip(form.seo) as BrandForm["seo"],
    announcement: {
      ...form.announcement,
      ...(form.announcement.href?.trim() ? {} : { href: undefined }),
    },
  };
}

/**
 * The overrides to store: only what differs from brand.config.ts, so a value
 * the owner never touched keeps following the developer's defaults. Keys the
 * form doesn't edit (currency) keep their existing override.
 */
export function overridesFromForm(
  defaults: BrandConfig,
  form: BrandForm,
  existing: BrandOverrides,
): BrandOverrides {
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(existing)) {
    if (
      !(EDITABLE_BRAND_KEYS as readonly string[]).includes(key) &&
      key in brandOverridesSchema.shape
    ) {
      out[key] = value;
    }
  }
  for (const key of EDITABLE_BRAND_KEYS) {
    const next = form[key];
    const base = defaults[key];
    if (next !== null && typeof next === "object") {
      const changed = Object.fromEntries(
        Object.entries(next).filter(
          ([k, v]) => v !== undefined && !same(v, (base as Record<string, unknown>)[k]),
        ),
      );
      if (Object.keys(changed).length > 0) out[key] = changed;
    } else if (!same(next, base)) {
      out[key] = next;
    }
  }
  return out as BrandOverrides;
}

export type ContrastWarning = { pair: string; ratio: number };

/**
 * Pairs that must stay readable. Text colours on primary/secondary/accent are
 * picked automatically (see theme.ts), so the check is on what the owner
 * chose: the closer of black-ish/white-ish text to their colour.
 */
export function contrastWarnings(colors: BrandConfig["colors"]): ContrastWarning[] {
  const light = colors.background;
  const dark = colors.foreground;
  const pairs: [string, string, string, number][] = [
    ["Text on background", colors.foreground, colors.background, 4.5],
    ["Text on muted", colors.foreground, colors.muted, 4.5],
    ["Button text on primary", readableOn(colors.primary, light, dark), colors.primary, 4.5],
    ["Text on secondary", readableOn(colors.secondary, light, dark), colors.secondary, 4.5],
    ["Text on accent", readableOn(colors.accent, light, dark), colors.accent, 3],
    ["Error text on background", colors.destructive, colors.background, 4.5],
    // Brand-colored text is adjusted automatically (--primary-text); the focus ring isn't.
    ["Focus ring on background", colors.primary, colors.background, 3],
  ];
  return pairs
    .map(([pair, fg, bg, min]) => ({ pair, ratio: contrastRatio(fg, bg), min }))
    .filter((p) => p.ratio < p.min)
    .map(({ pair, ratio }) => ({ pair, ratio: Math.round(ratio * 10) / 10 }));
}
