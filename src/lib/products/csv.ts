import { csvToRecords, CsvParseError } from "@/lib/csv/csv";
import { minorUnits, toMinorUnits, toMajorUnits } from "@/lib/money/money";
import { SLUG_PATTERN } from "@/lib/text/slug";

import { parseTags, PRODUCT_STATUSES, type ProductStatusValue } from "./editor";
import { MAX_OPTIONS, MAX_VARIANTS } from "./variants";

/**
 * Product CSV, one row per variant (the layout Shopify and most spreadsheets
 * use). Product columns are read from the first row of each handle; later rows
 * of the same handle only need option values and variant columns.
 *
 * On import an empty product or stock cell means "leave as is" for existing
 * products. Images aren't imported (upload them in the editor); `image_url` is
 * exported for reference only.
 */
export const PRODUCT_CSV_COLUMNS = [
  "handle",
  "title",
  "description_html",
  "status",
  "category",
  "tags",
  "seo_title",
  "seo_description",
  "low_stock_threshold",
  "allow_backorder",
  "option1_name",
  "option1_value",
  "option2_name",
  "option2_value",
  "option3_name",
  "option3_value",
  "sku",
  "barcode",
  "price",
  "compare_at_price",
  "cost",
  "weight_grams",
  "stock",
  "image_url",
] as const;

export const MAX_IMPORT_ROWS = 5000;

export type CsvRowError = { line: number; column?: string; message: string };

export type ImportVariant = {
  line: number;
  optionValues: Record<string, string>;
  sku: string | null;
  barcode: string | null;
  priceCents: number;
  compareAtPriceCents: number | null;
  costCents: number | null;
  weightGrams: number | null;
  /** undefined = keep current stock (existing variants) / 0 (new). */
  stock: number | undefined;
};

export type ImportProduct = {
  line: number;
  handle: string;
  /** undefined = keep the current value when updating. */
  title: string | undefined;
  descriptionHtml: string | undefined;
  status: ProductStatusValue | undefined;
  categorySlug: string | null | undefined;
  tags: string[] | undefined;
  seoTitle: string | undefined;
  seoDescription: string | undefined;
  lowStockThreshold: number | undefined;
  allowBackorder: boolean | undefined;
  optionNames: string[];
  variants: ImportVariant[];
};

export type ParsedImport = { products: ImportProduct[]; errors: CsvRowError[]; rowCount: number };

const TRUE = new Set(["true", "yes", "1", "y"]);
const FALSE = new Set(["false", "no", "0", "n"]);

export function parseMoney(raw: string, currency: string): number | null {
  const text = raw.replace(/[\s,]/g, "").replace(/^[^\d.-]+/, "");
  const digits = minorUnits(currency);
  const pattern = digits === 0 ? /^\d+$/ : new RegExp(`^\\d+(\\.\\d{1,${digits}})?$`);
  if (!pattern.test(text)) return null;
  return toMinorUnits(Number(text), currency);
}

function parseInteger(raw: string, min: number, max: number): number | null {
  if (!/^-?\d+$/.test(raw)) return null;
  const n = Number(raw);
  return n >= min && n <= max ? n : null;
}

export function parseProductCsv(text: string, currency: string): ParsedImport {
  let parsed: ReturnType<typeof csvToRecords>;
  try {
    parsed = csvToRecords(text);
  } catch (error) {
    if (error instanceof CsvParseError) {
      return { products: [], errors: [{ line: error.line, message: error.message }], rowCount: 0 };
    }
    throw error;
  }
  const { headers, records } = parsed;
  const errors: CsvRowError[] = [];
  if (!headers.includes("handle") || !headers.includes("price")) {
    return {
      products: [],
      errors: [
        { line: 1, message: "The header row must include at least handle and price columns." },
      ],
      rowCount: records.length,
    };
  }
  if (records.length === 0) {
    return {
      products: [],
      errors: [{ line: 1, message: "The file has no product rows." }],
      rowCount: 0,
    };
  }
  if (records.length > MAX_IMPORT_ROWS) {
    return {
      products: [],
      errors: [{ line: 1, message: `Import at most ${MAX_IMPORT_ROWS} rows at a time.` }],
      rowCount: records.length,
    };
  }

  const products = new Map<string, ImportProduct>();
  const skuLines = new Map<string, number>();

  for (const { line, values } of records) {
    const err = (column: string | undefined, message: string) =>
      errors.push({ line, column, message });
    const cell = (c: string) => values[c] ?? "";
    const handle = cell("handle").toLowerCase();
    if (!handle) {
      err("handle", "Handle is required.");
      continue;
    }
    if (!SLUG_PATTERN.test(handle)) {
      err("handle", "Use lowercase letters, numbers and hyphens.");
      continue;
    }

    let product = products.get(handle);
    if (!product) {
      const status = cell("status").toUpperCase();
      const threshold = cell("low_stock_threshold");
      const backorder = cell("allow_backorder").toLowerCase();
      const optionNames = [1, 2, 3].map((n) => cell(`option${n}_name`)).filter(Boolean);
      product = {
        line,
        handle,
        title: cell("title") || undefined,
        descriptionHtml: cell("description_html") || undefined,
        status: undefined,
        categorySlug: cell("category") ? cell("category").toLowerCase() : undefined,
        tags: cell("tags") ? parseTags(cell("tags")) : undefined,
        seoTitle: cell("seo_title") || undefined,
        seoDescription: cell("seo_description") || undefined,
        lowStockThreshold: undefined,
        allowBackorder: undefined,
        optionNames,
        variants: [],
      };
      if (status) {
        if ((PRODUCT_STATUSES as readonly string[]).includes(status)) {
          product.status = status as ProductStatusValue;
        } else err("status", "Use draft, active or archived.");
      }
      if (threshold) {
        const n = parseInteger(threshold, 0, 100_000);
        if (n === null) err("low_stock_threshold", "Enter a whole number.");
        else product.lowStockThreshold = n;
      }
      if (backorder) {
        if (TRUE.has(backorder)) product.allowBackorder = true;
        else if (FALSE.has(backorder)) product.allowBackorder = false;
        else err("allow_backorder", "Use true or false.");
      }
      if ((product.title?.length ?? 0) > 200) err("title", "Use at most 200 characters.");
      if ((product.seoTitle?.length ?? 0) > 70) err("seo_title", "Use at most 70 characters.");
      if ((product.seoDescription?.length ?? 0) > 160)
        err("seo_description", "Use at most 160 characters.");
      if (new Set(optionNames.map((n) => n.toLowerCase())).size !== optionNames.length) {
        err("option1_name", "Option names must be different.");
      }
      products.set(handle, product);
    }

    // Option values, in the product's option order.
    const optionValues: Record<string, string> = {};
    product.optionNames.forEach((name, i) => {
      const value = cell(`option${i + 1}_value`);
      if (!value) err(`option${i + 1}_value`, `Enter a value for ${name}.`);
      else optionValues[name] = value;
    });
    for (let n = product.optionNames.length + 1; n <= MAX_OPTIONS; n++) {
      if (cell(`option${n}_value`))
        err(`option${n}_value`, `There is no option ${n} name on the product's first row.`);
    }

    const price = parseMoney(cell("price"), currency);
    if (price === null)
      err("price", cell("price") ? "Enter a price like 24.00." : "Price is required.");
    const optionalMoney = (column: string) => {
      if (!cell(column)) return null;
      const value = parseMoney(cell(column), currency);
      if (value === null) err(column, "Enter an amount like 24.00.");
      return value;
    };
    const compareAt = optionalMoney("compare_at_price");
    const cost = optionalMoney("cost");
    if (price !== null && compareAt !== null && compareAt <= price) {
      err("compare_at_price", "Must be higher than the price.");
    }
    let weight: number | null = null;
    if (cell("weight_grams")) {
      weight = parseInteger(cell("weight_grams"), 0, 1_000_000);
      if (weight === null) err("weight_grams", "Enter a whole number of grams.");
    }
    let stock: number | undefined;
    if (cell("stock")) {
      const n = parseInteger(cell("stock"), 0, 1_000_000);
      if (n === null) err("stock", "Enter a whole number, 0 or more.");
      else stock = n;
    }
    const sku = cell("sku") || null;
    if (sku) {
      const key = sku.toLowerCase();
      const first = skuLines.get(key);
      if (first !== undefined) err("sku", `SKU ${sku} is also on line ${first}.`);
      else skuLines.set(key, line);
      if (sku.length > 64) err("sku", "Use at most 64 characters.");
    }

    const key = product.optionNames.map((n) => optionValues[n] ?? "").join("\u0001");
    if (
      product.variants.some(
        (v) => product.optionNames.map((n) => v.optionValues[n] ?? "").join("\u0001") === key,
      )
    ) {
      err(
        undefined,
        product.optionNames.length
          ? "This combination of options is listed twice."
          : "Products without options can have only one row.",
      );
    }
    if (product.variants.length >= MAX_VARIANTS)
      err(undefined, `A product can have at most ${MAX_VARIANTS} variants.`);

    product.variants.push({
      line,
      optionValues,
      sku,
      barcode: cell("barcode") || null,
      priceCents: price ?? 0,
      compareAtPriceCents: compareAt,
      costCents: cost,
      weightGrams: weight,
      stock,
    });
  }

  return { products: [...products.values()], errors, rowCount: records.length };
}

/** Error report the admin can open next to their file. */
export function errorReportRows(errors: readonly CsvRowError[]): string[][] {
  return errors.map((e) => [String(e.line), e.column ?? "", e.message]);
}

export function formatMoneyCell(cents: number | null, currency: string): string {
  if (cents === null) return "";
  return toMajorUnits(cents, currency).toFixed(minorUnits(currency));
}
