import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { afterAll, describe, expect, it } from "vitest";

import defaultBrand from "../../brand.config";
import bold from "../../examples/brand-bold/brand.config";
import minimal from "../../examples/brand-minimal/brand.config";
import { brandSchema, type BrandConfigInput } from "../../src/lib/brand/schema";
import { brandToCssVariables } from "../../src/lib/brand/theme";
import { contrastRatio } from "../../src/lib/brand/color";
import {
  brandLogos,
  buildBrand,
  checkBrand,
  colorWarnings,
  isCurrency,
  isLocale,
  renderBrandConfig,
  STYLES,
  type BrandAnswers,
} from "./brand-init";

const REPO = join(import.meta.dirname, "..", "..");
const SCHEMA = join(REPO, "src/lib/brand/schema");
const tmp = mkdtempSync(join(tmpdir(), "brand-init-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));

const answers: BrandAnswers = {
  name: "Harbor & Pine",
  tagline: "Coastal goods, made to last.",
  style: "classic",
  currency: "eur",
  locale: "en-IE",
  email: "hello@harbor.example",
};

describe("example brands", () => {
  const examples = { minimal, bold };

  it.each(Object.entries(examples))("%s is a valid brand with readable colors", (_, config) => {
    expect(checkBrand(config)).toEqual({ ok: true });
    expect(colorWarnings(config.colors)).toEqual([]);
  });

  it("each looks different from the demo and from each other", () => {
    const vars = [defaultBrand, minimal, bold].map((b) =>
      brandToCssVariables(brandSchema.parse(b)),
    );
    for (const key of ["--primary", "--radius", "--brand-font-heading"] as const) {
      expect(new Set(vars.map((v) => v[key])).size, key).toBe(3);
    }
  });

  it.each(Object.keys(examples))("%s ships the logos its config points at", (name) => {
    const files = readdirSync(join(REPO, "examples", `brand-${name}`, "public", "brand"));
    const config = examples[name as keyof typeof examples];
    for (const path of [
      config.logo.default,
      config.logo.inverse,
      config.logo.mark,
      config.favicon,
    ]) {
      expect(files).toContain(path!.replace("/brand/", ""));
    }
  });
});

describe("buildBrand", () => {
  it.each(Object.keys(STYLES))("the %s style makes a valid, readable brand", (style) => {
    const config = buildBrand({ ...answers, style: style as BrandAnswers["style"] });
    expect(checkBrand(config)).toEqual({ ok: true });
    expect(colorWarnings(config.colors)).toEqual([]);
  });

  it("uses the answers and fills the rest", () => {
    const config = buildBrand({
      ...answers,
      primary: "#0E7490",
      radius: 0.75,
      headingFont: "lora",
    });
    expect(config.colors.primary).toBe("#0e7490");
    expect(config.currency).toEqual({ base: "EUR", locale: "en-IE" });
    expect(config.fonts).toEqual({ heading: "lora", body: "inter" });
    expect(config.radius).toBe(0.75);
    expect(config.seo.titleTemplate).toBe("%s | Harbor & Pine");
    expect(config.seo.defaultTitle).toBe("Harbor & Pine: coastal goods, made to last");
    expect(config.logo.alt).toBe("Harbor & Pine");
  });

  it("reports problems instead of throwing", () => {
    const result = checkBrand(buildBrand({ ...answers, email: "nope" }));
    expect(result.ok).toBe(false);
    expect(!result.ok && result.problems.join()).toMatch(/contact\.email/);
  });
});

describe("answer checks", () => {
  it("accepts real currencies and locales only", () => {
    expect(isCurrency("gbp")).toBe(true);
    expect(isCurrency("XX")).toBe(false);
    expect(isLocale("fr-CA")).toBe(true);
    expect(isLocale("not a locale")).toBe(false);
  });
});

describe("renderBrandConfig", () => {
  it("writes a file that imports back to the same brand", async () => {
    const config = buildBrand(answers);
    const file = join(tmp, "render.config.ts");
    writeFileSync(file, await renderBrandConfig(config, SCHEMA));
    const loaded = ((await import(file)) as { default: BrandConfigInput }).default;
    expect(loaded).toEqual(config);
    expect(readFileSync(file, "utf8")).toContain('name: "Harbor & Pine"');
  });
});

describe("brandLogos", () => {
  const config = brandSchema.parse(buildBrand({ ...answers, name: `Rock <&> "Roll"` }));
  const logos = brandLogos(config);

  it("escapes the name", () => {
    expect(logos["logo.svg"]).toContain("Rock &lt;&amp;&gt; &quot;Roll&quot;");
    expect(logos["logo.svg"]).not.toContain("<&>");
  });

  it("puts a readable letter on the brand color", () => {
    const fill = /<text[^>]*fill="(#[0-9a-f]{6})"/.exec(logos["mark.svg"])![1]!;
    expect(contrastRatio(fill, config.colors.primary)).toBeGreaterThanOrEqual(4.5);
  });
});

describe("npm run brand:init", () => {
  const run = (args: string[], input = "") =>
    execFileSync("npx", ["tsx", join(REPO, "scripts/brand-init.ts"), ...args], {
      cwd: REPO,
      input,
      encoding: "utf8",
    });

  it("asks questions and writes a working brand.config.ts and logos", async () => {
    const dir = join(tmp, "interactive");
    // name, tagline, style, primary, accent (one bad try), heading, body, radius, currency,
    // locale, email, logos?, overwrite?
    const out = run(
      ["--dir", dir],
      "Harbor & Pine\nCoastal goods.\n2\n#0e7490\nblue\n#f59e0b\n7\n\n0.75\nEUR\nen-IE\nhi@harbor.example\ny\ny\n",
    );
    expect(out).toContain("Use a 6-digit hex color");
    expect(out).toContain("Done.");
    const loaded = ((await import(join(dir, "brand.config.ts"))) as { default: BrandConfigInput })
      .default;
    expect(checkBrand(loaded)).toEqual({ ok: true });
    expect(loaded).toMatchObject({
      name: "Harbor & Pine",
      colors: { primary: "#0e7490", accent: "#f59e0b" },
      fonts: { heading: "lora", body: "geist" },
      radius: 0.75,
      currency: { base: "EUR" },
    });
    expect(readdirSync(join(dir, "public", "brand")).sort()).toEqual([
      "logo-inverse.svg",
      "logo.svg",
      "mark.svg",
    ]);
  });

  it("applies an example brand with its logos", async () => {
    const dir = join(tmp, "example");
    run(["--dir", dir, "--example", "bold", "--yes"]);
    const loaded = ((await import(join(dir, "brand.config.ts"))) as { default: BrandConfigInput })
      .default;
    expect(loaded).toEqual(bold);
    expect(readFileSync(join(dir, "public/brand/logo.svg"), "utf8")).toBe(
      readFileSync(join(REPO, "examples/brand-bold/public/brand/logo.svg"), "utf8"),
    );
  });

  it("refuses an unknown example and changes nothing", () => {
    expect(() => run(["--dir", join(tmp, "unknown"), "--example", "nope", "--yes"])).toThrow(
      /No example "nope"/,
    );
  });
});
