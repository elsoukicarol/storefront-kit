import { describe, expect, it } from "vitest";

import { contrastRatio, hexToRgb, mix, readableOn, relativeLuminance, rgbToHex } from "./color";

describe("color helpers", () => {
  it("round-trips hex and rgb", () => {
    expect(hexToRgb("#1f4e3d")).toEqual({ r: 31, g: 78, b: 61 });
    expect(rgbToHex({ r: 31, g: 78, b: 61 })).toBe("#1f4e3d");
  });

  it("rejects malformed hex", () => {
    expect(() => hexToRgb("#fff")).toThrow();
    expect(() => hexToRgb("red")).toThrow();
  });

  it("computes WCAG luminance and contrast", () => {
    expect(relativeLuminance("#ffffff")).toBeCloseTo(1);
    expect(relativeLuminance("#000000")).toBeCloseTo(0);
    expect(contrastRatio("#ffffff", "#000000")).toBeCloseTo(21);
    expect(contrastRatio("#777777", "#777777")).toBeCloseTo(1);
    // Reference value from the WCAG contrast checker.
    expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
  });

  it("mixes colors", () => {
    expect(mix("#000000", "#ffffff", 0.5)).toBe("#808080");
    expect(mix("#ff0000", "#0000ff", 1)).toBe("#ff0000");
  });

  it("prefers brand light/dark colors for readable text", () => {
    expect(readableOn("#1f4e3d", "#fffdf9", "#1c1b19")).toBe("#fffdf9");
    expect(readableOn("#f3efe8", "#fffdf9", "#1c1b19")).toBe("#1c1b19");
  });

  it("falls back to black/white when brand colors fail AA", () => {
    // Mid gray: neither brand color reaches 4.5:1 → pick the better of black/white.
    const pick = readableOn("#808080", "#999999", "#666666");
    expect(["#000000", "#ffffff"]).toContain(pick);
    expect(contrastRatio(pick, "#808080")).toBeGreaterThan(4.5);
  });
});
