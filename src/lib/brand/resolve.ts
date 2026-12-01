import { brandOverridesSchema, brandSchema, type BrandConfig } from "./schema";

type PlainObject = Record<string, unknown>;

function isPlainObject(value: unknown): value is PlainObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Deep-merge `patch` over `base`. Objects merge recursively; arrays and
 * primitives replace; `undefined` and `null` in the patch are ignored (an admin
 * clearing a field means "use the default", not "unset it").
 */
export function deepMerge<T>(base: T, patch: unknown): T {
  if (!isPlainObject(base) || !isPlainObject(patch)) {
    return patch === undefined || patch === null ? base : (patch as T);
  }
  const result: PlainObject = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined || value === null) continue;
    result[key] = deepMerge(result[key], value);
  }
  return result as T;
}

export type ResolveBrandResult = {
  brand: BrandConfig;
  /** Top-level keys whose overrides were invalid and therefore ignored. */
  rejectedKeys: string[];
};

/**
 * Build the effective brand: `brand.config.ts` defaults with admin overrides
 * (from the DB) on top.
 *
 * Overrides are applied key by key, and a key whose merged value fails
 * validation is dropped instead of breaking the whole storefront. This keeps
 * the site up if, say, the schema evolves and an old stored value no longer
 * fits.
 */
export function resolveBrand(defaults: unknown, overrides: unknown): ResolveBrandResult {
  const base = brandSchema.parse(defaults);
  if (!isPlainObject(overrides)) return { brand: base, rejectedKeys: [] };

  const rejectedKeys: string[] = [];
  let merged: BrandConfig = base;
  const allowedKeys = Object.keys(brandOverridesSchema.shape);

  for (const [key, value] of Object.entries(overrides)) {
    if (!allowedKeys.includes(key)) {
      rejectedKeys.push(key);
      continue;
    }
    const candidate = deepMerge(merged, { [key]: value });
    const field = brandSchema.shape[key as keyof typeof brandSchema.shape];
    const parsed = field.safeParse(candidate[key as keyof BrandConfig]);
    if (parsed.success) {
      merged = { ...merged, [key]: parsed.data };
    } else {
      rejectedKeys.push(key);
    }
  }

  return { brand: merged, rejectedKeys };
}
