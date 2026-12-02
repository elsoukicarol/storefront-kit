import { describe, expect, it } from "vitest";

import { diffFields } from "@/lib/audit/diff";
import { parseCsv, csvToRecords, toCsv, CsvParseError } from "@/lib/csv/csv";
import { planAdjustment, stockLevel } from "@/lib/inventory/adjust";
import { checkImageUpload, mediaKey, sniffImageType } from "@/lib/media/validate";
import { applyPriceChange, keepCompareAt, validatePriceChange } from "@/lib/products/bulk";
import { parseMoney, parseProductCsv } from "@/lib/products/csv";
import {
  parseTags,
  productInputSchema,
  visibilityLabel,
  type ProductInput,
} from "@/lib/products/editor";
import {
  buildVariantGrid,
  cleanOptions,
  combinations,
  variantTitle,
  type VariantDraft,
} from "@/lib/products/variants";
import { slugify, uniqueSlug } from "@/lib/text/slug";

import { parseTableParams, tableHref } from "./table-params";

describe("slugs", () => {
  it("folds accents and punctuation", () => {
    expect(slugify("  Crème Brûlée & Friends!! ")).toBe("creme-brulee-and-friends");
    expect(slugify("---")).toBe("");
  });
  it("finds a free slug", () => {
    expect(uniqueSlug("mug", new Set())).toBe("mug");
    expect(uniqueSlug("mug", new Set(["mug", "mug-2"]))).toBe("mug-3");
  });
});

describe("CSV", () => {
  it("parses quotes, commas, newlines, CRLF and a BOM", () => {
    const text = '﻿a,b,c\r\n"x, y","he said ""hi""","line1\nline2"\r\n\r\n1,,3';
    expect(parseCsv(text)).toEqual([
      ["a", "b", "c"],
      ["x, y", 'he said "hi"', "line1\nline2"],
      ["1", "", "3"],
    ]);
  });
  it("reports unclosed quotes with a line number", () => {
    expect(() => parseCsv('a\n"oops')).toThrow(CsvParseError);
  });
  it("maps records by header and keeps spreadsheet line numbers", () => {
    const { records } = csvToRecords("Handle,Price\nmug,10\n,\nbowl,12");
    expect(records).toEqual([
      { line: 2, values: { handle: "mug", price: "10" } },
      { line: 4, values: { handle: "bowl", price: "12" } },
    ]);
  });
  it("round-trips and neutralizes formulas", () => {
    const csv = toCsv(
      ["a", "b"],
      [
        ["=SUM(A1)", 'x,"y"'],
        [-5, null],
      ],
    );
    expect(csv).toBe(`a,b\r\n'=SUM(A1),"x,""y"""\r\n-5,\r\n`);
    expect(parseCsv(csv)[1]).toEqual(["'=SUM(A1)", 'x,"y"']);
  });
});

describe("audit diff", () => {
  it("records only changed fields", () => {
    const before = { title: "Mug", price: 100, tags: ["a"], at: new Date("2026-01-01T00:00:00Z") };
    expect(
      diffFields(before, {
        title: "Mug",
        price: 120,
        tags: ["a", "b"],
        at: new Date("2026-01-01T00:00:00Z"),
      }),
    ).toEqual({
      price: [100, 120],
      tags: [["a"], ["a", "b"]],
    });
    expect(diffFields(before, { title: "Mug" })).toBeNull();
  });
  it("summarizes long values", () => {
    const diff = diffFields({ html: "a" }, { html: "x".repeat(500) });
    expect(String(diff!.html![1])).toMatch(/… \(500 chars\)$/);
  });
});

describe("inventory adjustments", () => {
  it("adds, removes and sets", () => {
    expect(planAdjustment(5, { mode: "add", quantity: 10, reason: "RESTOCK" })).toEqual({
      ok: true,
      delta: 10,
      stockAfter: 15,
    });
    expect(planAdjustment(5, { mode: "remove", quantity: 2, reason: "DAMAGED" })).toEqual({
      ok: true,
      delta: -2,
      stockAfter: 3,
    });
    expect(planAdjustment(5, { mode: "set", quantity: 3, reason: "CORRECTION" })).toEqual({
      ok: true,
      delta: -2,
      stockAfter: 3,
    });
  });
  it("refuses nonsense", () => {
    expect(planAdjustment(5, { mode: "remove", quantity: 6, reason: "DAMAGED" }).ok).toBe(false);
    expect(planAdjustment(5, { mode: "add", quantity: 1, reason: "DAMAGED" }).ok).toBe(false);
    expect(planAdjustment(5, { mode: "set", quantity: 2, reason: "RESTOCK" }).ok).toBe(false);
    expect(planAdjustment(5, { mode: "set", quantity: 5, reason: "CORRECTION" }).ok).toBe(false);
    expect(planAdjustment(5, { mode: "add", quantity: 1.5, reason: "RESTOCK" }).ok).toBe(false);
  });
  it("classifies stock levels", () => {
    expect([stockLevel(0, 5), stockLevel(-2, 5), stockLevel(5, 5), stockLevel(6, 5)]).toEqual([
      "out",
      "out",
      "low",
      "ok",
    ]);
  });
});

describe("upload validation", () => {
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
  it("sniffs real image types", () => {
    expect(sniffImageType(png)).toBe("image/png");
    expect(sniffImageType(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffImageType(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(sniffImageType(new TextEncoder().encode("\0\0\0\x1cftypavif"))).toBe("image/avif");
    expect(sniffImageType(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
  });
  it("checks size and content", () => {
    expect(checkImageUpload({ name: "a.png", size: 9, bytes: png })).toEqual({
      ok: true,
      type: "image/png",
    });
    expect(checkImageUpload({ name: "a.png", size: 11 * 1024 * 1024, bytes: png }).ok).toBe(false);
    expect(
      checkImageUpload({ name: "a.exe", size: 2, bytes: new Uint8Array([0x4d, 0x5a]) }).ok,
    ).toBe(false);
  });
  it("builds safe storage keys", () => {
    expect(mediaKey("../../etc/My Photo.JPG", "abc", "webp")).toBe(
      "products/abc-etc-my-photo.webp",
    );
  });
});

describe("bulk price changes", () => {
  it("applies percent, amount and set", () => {
    expect(applyPriceChange(2000, { mode: "percent", value: -15 })).toBe(1700);
    expect(applyPriceChange(1999, { mode: "percent", value: 10 })).toBe(2199);
    expect(applyPriceChange(500, { mode: "amount", value: -800 })).toBe(0);
    expect(applyPriceChange(500, { mode: "set", value: 1234 })).toBe(1234);
  });
  it("validates and clears compare-at prices that no longer apply", () => {
    expect(validatePriceChange({ mode: "percent", value: -100 })).not.toBeNull();
    expect(validatePriceChange({ mode: "set", value: 10.5 })).not.toBeNull();
    expect(validatePriceChange({ mode: "percent", value: 12.5 })).toBeNull();
    expect(keepCompareAt(3000, 2500)).toBe(3000);
    expect(keepCompareAt(3000, 3000)).toBeNull();
  });
});

describe("variant grid", () => {
  const base: VariantDraft = {
    optionValues: {},
    sku: "TEE",
    barcode: "",
    priceCents: 2500,
    compareAtPriceCents: null,
    costCents: 900,
    weightGrams: 200,
    stock: 7,
    imageMediaId: null,
  };
  it("expands every combination in order", () => {
    const options = [
      { name: "Size", values: ["S", "M"] },
      { name: "Color", values: ["Red", "Blue"] },
    ];
    expect(combinations(options).map((c) => variantTitle(options, c))).toEqual([
      "S / Red",
      "S / Blue",
      "M / Red",
      "M / Blue",
    ]);
  });
  it("keeps rows that still exist and copies prices into new ones", () => {
    const sizes = [{ name: "Size", values: ["S", "M"] }];
    const grid = buildVariantGrid(sizes, [{ ...base, id: "v1", optionValues: { Size: "S" } }]);
    expect(grid).toHaveLength(2);
    expect(grid[0]).toMatchObject({ id: "v1", sku: "TEE", stock: 7 });
    expect(grid[1]).toMatchObject({ priceCents: 2500, costCents: 900, sku: "", stock: 0 });
    expect(grid[1]!.id).toBeUndefined();
  });
  it("keeps rows when an option is renamed", () => {
    const before = [{ name: "Colour", values: ["Red"] }];
    const after = [{ name: "Color", values: ["Red"] }];
    const grid = buildVariantGrid(
      after,
      [{ ...base, id: "v1", optionValues: { Colour: "Red" } }],
      before,
    );
    expect(grid).toEqual([{ ...base, id: "v1", optionValues: { Color: "Red" } }]);
  });
  it("collapses to one default variant without options", () => {
    expect(buildVariantGrid([], [{ ...base, id: "v1", optionValues: { Size: "S" } }])).toEqual([
      { ...base, id: "v1", optionValues: {} },
    ]);
  });
  it("cleans blank and duplicate options", () => {
    expect(
      cleanOptions([
        { name: " Size ", values: ["S", " S", ""] },
        { name: "size", values: ["M"] },
        { name: "", values: ["x"] },
      ]),
    ).toEqual([{ name: "Size", values: ["S"] }]);
  });
});

describe("product input", () => {
  const valid: ProductInput = {
    title: "Tee",
    slug: "tee",
    descriptionHtml: "<p>Soft</p>",
    status: "ACTIVE",
    publishAt: null,
    categoryId: null,
    collectionIds: [],
    tags: ["cotton"],
    seoTitle: null,
    seoDescription: null,
    lowStockThreshold: 5,
    allowBackorder: false,
    options: [{ name: "Size", values: ["S", "M"] }],
    variants: ["S", "M"].map((s) => ({
      optionValues: { Size: s },
      sku: `TEE-${s}`,
      barcode: null,
      priceCents: 2500,
      compareAtPriceCents: null,
      costCents: null,
      weightGrams: null,
      stock: 1,
      imageMediaId: null,
    })),
    images: [],
  };
  it("accepts a valid product", () => {
    expect(productInputSchema.safeParse(valid).success).toBe(true);
  });
  it("rejects duplicate SKUs, mismatched variants and bad compare-at prices", () => {
    const dupSku = { ...valid, variants: valid.variants.map((v) => ({ ...v, sku: "SAME" })) };
    expect(productInputSchema.safeParse(dupSku).success).toBe(false);
    const wrong = { ...valid, variants: [{ ...valid.variants[0]!, optionValues: { Size: "XL" } }] };
    expect(productInputSchema.safeParse(wrong).success).toBe(false);
    const compare = {
      ...valid,
      variants: [valid.variants[0]!, { ...valid.variants[1]!, compareAtPriceCents: 2500 }],
    };
    expect(productInputSchema.safeParse(compare).success).toBe(false);
    expect(productInputSchema.safeParse({ ...valid, slug: "Bad Slug" }).success).toBe(false);
  });
  it("won't publish a free product by accident", () => {
    const free = { ...valid, variants: valid.variants.map((v) => ({ ...v, priceCents: 0 })) };
    expect(productInputSchema.safeParse(free).success).toBe(false);
    expect(productInputSchema.safeParse({ ...free, status: "DRAFT" }).success).toBe(true);
  });
  it("parses tags and labels visibility", () => {
    expect(parseTags("Linen, summer ,linen,, New  in")).toEqual(["Linen", "summer", "New in"]);
    const now = new Date("2026-06-01");
    expect(visibilityLabel("ACTIVE", new Date("2026-07-01"), now)).toBe("Scheduled");
    expect(visibilityLabel("ACTIVE", null, now)).toBe("Active");
  });
});

describe("product CSV import", () => {
  const header = "handle,title,status,option1_name,option1_value,sku,price,compare_at_price,stock";
  it("groups variant rows under their product", () => {
    const csv = `${header}\ntee,Tee,active,Size,S,TEE-S,25.00,30,4\ntee,,,,M,TEE-M,25,,\nmug,Mug,,,,MUG,$12.5,,`;
    const { products, errors } = parseProductCsv(csv, "USD");
    expect(errors).toEqual([]);
    expect(products).toHaveLength(2);
    expect(products[0]).toMatchObject({
      handle: "tee",
      title: "Tee",
      status: "ACTIVE",
      optionNames: ["Size"],
    });
    expect(
      products[0]!.variants.map((v) => [
        v.optionValues,
        v.priceCents,
        v.compareAtPriceCents,
        v.stock,
      ]),
    ).toEqual([
      [{ Size: "S" }, 2500, 3000, 4],
      [{ Size: "M" }, 2500, null, undefined],
    ]);
    expect(products[1]).toMatchObject({ status: undefined, optionNames: [] });
    expect(products[1]!.variants[0]!.priceCents).toBe(1250);
  });
  it("reports every bad row with its line and column", () => {
    const csv = `${header}\nBad Handle,X,,,,,1,,\ntee,Tee,live,Size,,DUP,abc,,-1\nshirt,Shirt,,,,DUP,10,5,`;
    const { errors } = parseProductCsv(csv, "USD");
    expect(errors).toEqual([
      { line: 2, column: "handle", message: "Use lowercase letters, numbers and hyphens." },
      { line: 3, column: "status", message: "Use draft, active or archived." },
      { line: 3, column: "option1_value", message: "Enter a value for Size." },
      { line: 3, column: "price", message: "Enter a price like 24.00." },
      { line: 3, column: "stock", message: "Enter a whole number, 0 or more." },
      { line: 4, column: "compare_at_price", message: "Must be higher than the price." },
      { line: 4, column: "sku", message: "SKU DUP is also on line 3." },
    ]);
  });
  it("needs the key columns and catches duplicate combinations", () => {
    expect(parseProductCsv("title\nx", "USD").errors[0]!.message).toMatch(/handle and price/);
    const dup = parseProductCsv(`${header}\nmug,Mug,,,,,1,,\nmug,,,,,,1,,`, "USD");
    expect(dup.errors[0]!.message).toMatch(/only one row/);
  });
  it("parses money per currency", () => {
    expect(parseMoney("1,234.5", "USD")).toBe(123450);
    expect(parseMoney("12.345", "USD")).toBeNull();
    expect(parseMoney("1500", "JPY")).toBe(1500);
    expect(parseMoney("15.5", "JPY")).toBeNull();
  });
});

describe("admin table params", () => {
  const config = {
    sorts: ["title", "updated"] as const,
    defaultSort: "updated" as const,
    filters: { status: ["ACTIVE", "DRAFT"] },
  };
  it("falls back to defaults for junk", () => {
    expect(
      parseTableParams({ sort: "drop table", dir: "up", page: "-3", status: "NOPE" }, config),
    ).toEqual({
      q: "",
      sort: "updated",
      dir: "desc",
      page: 1,
      filters: {},
    });
  });
  it("round-trips through hrefs", () => {
    const params = parseTableParams(
      { q: "mug", sort: "title", dir: "asc", page: "3", status: "DRAFT" },
      config,
    );
    expect(tableHref("/admin/products", params, { page: 1 })).toBe(
      "/admin/products?q=mug&status=DRAFT&sort=title&dir=asc",
    );
  });
});
