import { describe, expect, it } from "vitest";

import { contrastRatio, mix } from "./color";
import { testBrand } from "./fixtures";
import { brandSchema } from "./schema";
import { brandToCssVariables, cssVariablesToCss } from "./theme";

const brand = brandSchema.parse(testBrand);

describe("brandToCssVariables", () => {
  const vars = brandToCssVariables(brand);

  it("maps the palette onto the shadcn token names", () => {
    expect(vars["--primary"]).toBe("#112233");
    expect(vars["--background"]).toBe("#ffffff");
    expect(vars["--destructive"]).toBe("#cc0000");
    expect(vars["--ring"]).toBe("#112233");
  });

  it("derives AA-readable foregrounds for every surface", () => {
    for (const surface of ["primary", "secondary", "accent", "muted", "destructive"] as const) {
      const ratio = contrastRatio(vars[`--${surface}-foreground`]!, vars[`--${surface}`]!);
      expect(ratio, surface).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("derives an AA-readable brand text color, even from a light brand color", () => {
    const light = brandToCssVariables({
      ...brand,
      colors: { ...brand.colors, primary: "#38bdf8" },
    });
    expect(light["--primary"]).toBe("#38bdf8");
    expect(contrastRatio(light["--primary-text"]!, light["--background"]!)).toBeGreaterThanOrEqual(
      4.5,
    );
    expect(contrastRatio(light["--accent-text"]!, light["--background"]!)).toBeGreaterThanOrEqual(
      4.5,
    );
    // Already readable: unchanged.
    expect(vars["--primary-text"]).toBe("#112233");
  });

  it("keeps brand text readable on a faint brand tint (active filter chips)", () => {
    // #0e7490 passes on white but not on its own 10% tint: axe caught it in the admin.
    for (const primary of ["#0e7490", "#38bdf8", "#1f4e3d", "#db2777"]) {
      const v = brandToCssVariables({ ...brand, colors: { ...brand.colors, primary } });
      const tint = mix(primary, v["--background"]!, 0.1);
      expect(contrastRatio(v["--primary-text"]!, tint), primary).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(v["--primary-text"]!, v["--background"]!)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("emits radius and font variables", () => {
    expect(vars["--radius"]).toBe("0.5rem");
    expect(vars["--brand-font-heading"]).toBe("var(--font-lora)");
    expect(vars["--brand-font-body"]).toBe("var(--font-inter)");
  });
});

describe("cssVariablesToCss", () => {
  it("serializes a :root rule", () => {
    expect(cssVariablesToCss({ "--a": "#fff", "--b": "1rem" })).toBe(":root{--a:#fff;--b:1rem;}");
  });

  it("refuses values that could break out of the style tag", () => {
    expect(() => cssVariablesToCss({ "--a": "red;}</style><script>" })).toThrow();
    expect(() => cssVariablesToCss({ "bad name": "1" })).toThrow();
  });
});
