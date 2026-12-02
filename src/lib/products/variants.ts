/**
 * Variant grid for the product editor: options (Size: S, M, L × Color: Red,
 * Blue) expand into one variant per combination. Regenerating keeps the data
 * of combinations that still exist, so adding a color never wipes prices,
 * SKUs or stock of the rest.
 */
export const MAX_OPTIONS = 3;
export const MAX_VALUES_PER_OPTION = 50;
export const MAX_VARIANTS = 250;
export const DEFAULT_VARIANT_TITLE = "Default";

export type OptionInput = { name: string; values: string[] };

export type VariantDraft = {
  /** Existing variant id; absent for new rows. */
  id?: string;
  /** Option name → value; empty for the single default variant. */
  optionValues: Record<string, string>;
  sku: string;
  barcode: string;
  priceCents: number;
  compareAtPriceCents: number | null;
  costCents: number | null;
  weightGrams: number | null;
  /** Current stock (read-only for existing variants), or initial stock for new ones. */
  stock: number;
  imageMediaId: string | null;
};

/** Trimmed options with blank names/values and duplicates removed. */
export function cleanOptions(options: readonly OptionInput[]): OptionInput[] {
  const seen = new Set<string>();
  const result: OptionInput[] = [];
  for (const option of options) {
    const name = option.name.trim();
    if (!name || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    const values = [...new Set(option.values.map((v) => v.trim()).filter(Boolean))];
    if (values.length > 0) result.push({ name, values });
  }
  return result;
}

export function combinationCount(options: readonly OptionInput[]): number {
  return options.length === 0 ? 1 : options.reduce((n, o) => n * o.values.length, 1);
}

/** Every combination, in option order (first option varies slowest). */
export function combinations(options: readonly OptionInput[]): Record<string, string>[] {
  return options.reduce<Record<string, string>[]>(
    (acc, option) =>
      acc.flatMap((combo) => option.values.map((v) => ({ ...combo, [option.name]: v }))),
    [{}],
  );
}

export function variantKey(
  options: readonly OptionInput[],
  values: Record<string, string>,
): string {
  return options.map((o) => `${o.name}\u0000${values[o.name] ?? ""}`).join("\u0001");
}

export function variantTitle(
  options: readonly OptionInput[],
  values: Record<string, string>,
): string {
  if (options.length === 0) return DEFAULT_VARIANT_TITLE;
  return options.map((o) => values[o.name] ?? "").join(" / ");
}

function emptyVariant(template: VariantDraft | undefined): VariantDraft {
  return {
    optionValues: {},
    sku: "",
    barcode: "",
    priceCents: template?.priceCents ?? 0,
    compareAtPriceCents: template?.compareAtPriceCents ?? null,
    costCents: template?.costCents ?? null,
    weightGrams: template?.weightGrams ?? null,
    stock: 0,
    imageMediaId: null,
  };
}

/**
 * Rebuild the variant list for new options. Rows whose combination still
 * exists keep their data (matched by value; a renamed option keeps rows too,
 * because values are matched by position when the option count is unchanged).
 * New combinations copy price, cost and weight from the first existing row.
 */
export function buildVariantGrid(
  options: readonly OptionInput[],
  existing: readonly VariantDraft[],
  previousOptions: readonly OptionInput[] = options,
): VariantDraft[] {
  const template = existing[0];
  if (options.length === 0) {
    const keep = existing.find((v) => Object.keys(v.optionValues).length === 0) ?? existing[0];
    return [{ ...(keep ?? emptyVariant(undefined)), optionValues: {} }];
  }

  // Index existing rows by their values listed in option order (positional), so
  // renaming "Colour" to "Color" doesn't orphan every row.
  const byPosition = new Map<string, VariantDraft>();
  if (previousOptions.length === options.length) {
    for (const v of existing) {
      const key = previousOptions.map((o) => v.optionValues[o.name] ?? "").join("\u0001");
      byPosition.set(key, v);
    }
  }
  const byName = new Map(existing.map((v) => [variantKey(options, v.optionValues), v]));

  return combinations(options).map((values) => {
    const match =
      byName.get(variantKey(options, values)) ??
      byPosition.get(options.map((o) => values[o.name]).join("\u0001"));
    return match
      ? { ...match, optionValues: values }
      : { ...emptyVariant(template), optionValues: values };
  });
}
