/**
 * Variant selection on the product page: which variant matches the chosen
 * options, and which option values can still lead to a purchasable variant.
 */

export type VariantLike = {
  id: string;
  stock: number;
  /** Option name → value, e.g. { Size: "M", Color: "Red" } */
  options: Record<string, string>;
};

export type Selection = Record<string, string | undefined>;

export function isAvailable(variant: Pick<VariantLike, "stock">, allowBackorder: boolean): boolean {
  return allowBackorder || variant.stock > 0;
}

export function findVariant<V extends VariantLike>(
  variants: readonly V[],
  selection: Selection,
): V | undefined {
  return variants.find((v) =>
    Object.entries(v.options).every(([name, value]) => selection[name] === value),
  );
}

/** Start from the first available variant (or the first variant if all are sold out). */
export function initialSelection(
  variants: readonly VariantLike[],
  allowBackorder: boolean,
): Selection {
  const variant = variants.find((v) => isAvailable(v, allowBackorder)) ?? variants[0];
  return variant ? { ...variant.options } : {};
}

/**
 * Is `value` for option `name` purchasable together with the other current
 * selections? Used to grey out (but not hide) sold-out choices.
 */
export function isValueAvailable(
  variants: readonly VariantLike[],
  selection: Selection,
  name: string,
  value: string,
  allowBackorder: boolean,
): boolean {
  const candidate = { ...selection, [name]: value };
  return variants.some(
    (v) =>
      v.options[name] === value &&
      Object.entries(candidate).every(([n, val]) => val === undefined || v.options[n] === val) &&
      isAvailable(v, allowBackorder),
  );
}

/**
 * When a shopper picks a value that doesn't combine with the rest of the
 * selection (e.g. Red only exists in S), keep the new value and move the other
 * options to the closest existing variant.
 */
export function selectValue(
  variants: readonly VariantLike[],
  selection: Selection,
  name: string,
  value: string,
  allowBackorder: boolean,
): Selection {
  const next = { ...selection, [name]: value };
  if (findVariant(variants, next)) return next;
  const withValue = variants.filter((v) => v.options[name] === value);
  const score = (v: VariantLike) =>
    Object.entries(next).filter(([n, val]) => v.options[n] === val).length +
    (isAvailable(v, allowBackorder) ? 0.5 : 0);
  const best = withValue.sort((a, b) => score(b) - score(a))[0];
  return best ? { ...best.options } : next;
}
