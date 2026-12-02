import { describe, expect, it } from "vitest";

import { brandStringsFrom, findViolations } from "./brand-literals";

const strings = brandStringsFrom({
  name: "Meridian Goods",
  tagline: "Thoughtfully made",
  contact: { email: "hello@example.com" },
});

const rulesFor = (source: string) => findViolations("x.tsx", source, strings).map((v) => v.rule);

describe("findViolations", () => {
  it.each([
    ['<div style={{ color: "#ff0000" }} />', "hex-color"],
    ['const c = "#abc";', "hex-color"],
    ["background: rgb(10, 20, 30);", "css-color-function"],
    ["color: oklch(0.5 0.1 200);", "css-color-function"],
    ['<p className="text-zinc-900" />', "tailwind-palette-color"],
    ['<p className="bg-white" />', "tailwind-palette-color"],
    ['<p className="hover:border-red-500" />', "tailwind-palette-color"],
    ['<p className="bg-[#123456]" />', "tailwind-arbitrary-color"],
    ["<h1>Meridian Goods</h1>", "brand-string"],
    ["<a href='mailto:HELLO@example.com'>", "brand-string"],
  ])("flags %s", (source, rule) => {
    expect(rulesFor(source)).toContain(rule);
  });

  it.each([
    '<p className="bg-primary text-primary-foreground" />',
    '<p className="text-muted-foreground border-border" />',
    "<h1>{brand.name}</h1>",
    'style={{ background: "var(--primary)" }}',
    "<a href='#main'>Skip to content</a>",
    "&#8212;",
  ])("allows %s", (source) => {
    expect(rulesFor(source)).toEqual([]);
  });

  it("honours the per-line opt-out comment", () => {
    expect(rulesFor('fill="#1877f2" // brand-literal-ok: Facebook logo color')).toEqual([]);
  });

  it("reports line numbers", () => {
    const [violation] = findViolations("a.tsx", "ok\nok\nclassName='text-red-500'", strings);
    expect(violation?.line).toBe(3);
  });
});
