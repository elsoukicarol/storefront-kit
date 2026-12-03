/**
 * `npm run brand:init`: answer a few questions and get a new brand.config.ts (and,
 * if you like, simple text logos in public/brand/).
 *
 *   npm run brand:init                    interactive
 *   npm run brand:init -- --example bold  apply examples/brand-bold (config + logos)
 *   npm run brand:init -- --list          list the examples
 *
 * Options: --yes (don't ask before overwriting), --dir <path> (write somewhere other
 * than the repo root; used by tests).
 */
import { copyFileSync, existsSync, mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { createInterface } from "node:readline";
import { parseArgs } from "node:util";

import { brandSchema, type BrandConfigInput } from "../src/lib/brand/schema";
import {
  brandLogos,
  buildBrand,
  checkBrand,
  colorWarnings,
  FONT_CHOICES,
  isCurrency,
  isHexColor,
  isLocale,
  renderBrandConfig,
  STYLES,
  type BrandAnswers,
  type StyleKey,
} from "./lib/brand-init";

const REPO = join(import.meta.dirname, "..");
const EXAMPLES = join(REPO, "examples");

const { values: opts } = parseArgs({
  options: {
    example: { type: "string" },
    list: { type: "boolean", default: false },
    yes: { type: "boolean", short: "y", default: false },
    dir: { type: "string" },
  },
});
const ROOT = resolve(opts.dir ?? REPO);
const CONFIG = join(ROOT, "brand.config.ts");
const BRAND_DIR = join(ROOT, "public", "brand");

const rl = createInterface({
  input: process.stdin,
  output: process.stdout,
  terminal: process.stdin.isTTY,
});
// Read answers through the line iterator: it buffers, so answers piped in all at once
// (tests, scripts) aren't lost before their question is asked. End of input means
// "use the default".
const lines = rl[Symbol.asyncIterator]();
let inputClosed = false;

async function ask(question: string, fallback = ""): Promise<string> {
  const hint = fallback ? ` (${fallback})` : "";
  process.stdout.write(`${question}${hint}: `);
  if (inputClosed) {
    process.stdout.write("\n");
    return fallback;
  }
  const next = await lines.next();
  if (next.done) {
    inputClosed = true;
    process.stdout.write("\n");
    return fallback;
  }
  if (!process.stdin.isTTY) process.stdout.write(`${next.value}\n`);
  return next.value.trim() || fallback;
}

async function askValid(
  question: string,
  fallback: string,
  valid: (value: string) => boolean,
  error: string,
): Promise<string> {
  for (let tries = 0; tries < 5; tries++) {
    const value = await ask(question, fallback);
    if (valid(value)) return value;
    console.log(`  ${error}`);
    if (inputClosed) break;
  }
  throw new Error(`No valid answer for "${question}".`);
}

async function confirm(question: string, fallback = true): Promise<boolean> {
  if (opts.yes) return true;
  const answer = (await ask(`${question} ${fallback ? "[Y/n]" : "[y/N]"}`)).toLowerCase();
  return answer ? answer.startsWith("y") : fallback;
}

function listExamples(): string[] {
  if (!existsSync(EXAMPLES)) return [];
  return readdirSync(EXAMPLES)
    .filter((d) => existsSync(join(EXAMPLES, d, "brand.config.ts")))
    .map((d) => d.replace(/^brand-/, ""));
}

async function interactive(): Promise<{ config: BrandConfigInput; logos: boolean }> {
  console.log(
    "\nLet's set up your store's brand. Press Enter to accept the suggestion in brackets.\n",
  );
  const name = await askValid(
    "Store name",
    "",
    (v) => v.length >= 1 && v.length <= 60,
    "Use 1–60 characters.",
  );
  const tagline = await askValid(
    "Tagline (one line)",
    "",
    (v) => v.length <= 120,
    "Keep it under 120 characters.",
  );

  const styleKeys = Object.keys(STYLES) as StyleKey[];
  console.log("\nStarting style:");
  styleKeys.forEach((k, i) => console.log(`  ${i + 1}. ${STYLES[k].label}`));
  const styleIndex = await askValid("Choose 1–3", "1", (v) => /^[1-3]$/.test(v), "Type 1, 2 or 3.");
  const style = styleKeys[Number(styleIndex) - 1]!;
  const base = STYLES[style];

  const color = (q: string, fallback: string) =>
    askValid(q, fallback, isHexColor, "Use a 6-digit hex color like #1a2b3c.");
  const primary = await color("\nMain brand color (buttons, links)", base.colors.primary);
  const accent = await color("Accent color (highlights, ratings)", base.colors.accent);

  console.log("\nFonts:");
  FONT_CHOICES.forEach((f, i) =>
    console.log(`  ${String(i + 1).padStart(2)}. ${f.label} (${f.category})`),
  );
  const font = async (q: string, fallback: string) => {
    const fallbackIndex = String(FONT_CHOICES.findIndex((f) => f.key === fallback) + 1);
    const v = await askValid(
      q,
      fallbackIndex,
      (x) => Number(x) >= 1 && Number(x) <= FONT_CHOICES.length,
      `Type a number from 1 to ${FONT_CHOICES.length}.`,
    );
    return FONT_CHOICES[Number(v) - 1]!.key;
  };
  const headingFont = await font("Heading font", base.fonts.heading);
  const bodyFont = await font("Body font", base.fonts.body);
  const radius = Number(
    await askValid(
      "Corner radius in rem (0 = square, 1.5 = very round)",
      String(base.radius),
      (v) => v !== "" && Number(v) >= 0 && Number(v) <= 1.5,
      "Use a number from 0 to 1.5.",
    ),
  );

  const currency = (
    await askValid(
      "\nCurrency (ISO code)",
      "USD",
      isCurrency,
      "Use a 3-letter code like USD or EUR.",
    )
  ).toUpperCase();
  const locale = await askValid(
    "Locale for prices and dates",
    "en-US",
    isLocale,
    "Use a locale like en-US, en-GB or fr-FR.",
  );
  const email = await askValid(
    "Contact email (shown to customers)",
    "",
    (v) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
    "Use an email address like hello@yourstore.com.",
  );

  const answers: BrandAnswers = {
    name,
    tagline,
    style,
    primary,
    accent,
    headingFont,
    bodyFont,
    radius,
    currency,
    locale,
    email,
  };
  const config = buildBrand(answers);
  const warnings = colorWarnings(config.colors);
  if (warnings.length > 0) {
    console.log("\nSome text may be hard to read with these colors:");
    for (const w of warnings) console.log(`  - ${w}`);
    console.log("  You can still continue, and change colors later in Admin → Settings → Brand.");
  }
  const logos = await confirm(
    "\nCreate simple text logos in public/brand/ (replaces the demo logos)?",
  );
  return { config, logos };
}

async function fromExample(name: string): Promise<{ config: BrandConfigInput; source: string }> {
  const dir = join(EXAMPLES, `brand-${name.replace(/^brand-/, "")}`);
  if (!existsSync(join(dir, "brand.config.ts"))) {
    throw new Error(`No example "${name}". Available: ${listExamples().join(", ") || "none"}.`);
  }
  const mod = (await import(join(dir, "brand.config.ts"))) as { default: BrandConfigInput };
  return { config: mod.default, source: dir };
}

async function main() {
  if (opts.list) {
    console.log(listExamples().join("\n"));
    return;
  }

  let config: BrandConfigInput;
  let logoFiles: Record<string, string> = {};
  let copyFrom: string | null = null;

  if (opts.example) {
    const example = await fromExample(opts.example);
    config = example.config;
    copyFrom = join(example.source, "public", "brand");
  } else {
    const result = await interactive();
    config = result.config;
    if (result.logos) logoFiles = brandLogos(brandSchema.parse(config));
  }

  const check = checkBrand(config);
  if (!check.ok) {
    console.error("\nThat brand isn't valid:");
    for (const p of check.problems) console.error(`  - ${p}`);
    process.exitCode = 1;
    return;
  }

  const willWrite = [
    relative(ROOT, CONFIG) || CONFIG,
    ...(copyFrom && existsSync(copyFrom) ? readdirSync(copyFrom) : Object.keys(logoFiles)).map(
      (f) => join("public", "brand", f),
    ),
  ];
  console.log(`\nThis will write:\n${willWrite.map((f) => `  - ${f}`).join("\n")}`);
  if (!(await confirm("Replace these files?"))) {
    console.log("Nothing changed.");
    return;
  }

  const importPath = relative(ROOT, join(REPO, "src/lib/brand/schema")).replace(/\\/g, "/");
  mkdirSync(BRAND_DIR, { recursive: true });
  writeFileSync(
    CONFIG,
    await renderBrandConfig(config, importPath.startsWith(".") ? importPath : `./${importPath}`),
  );
  if (copyFrom && existsSync(copyFrom)) {
    for (const f of readdirSync(copyFrom)) copyFileSync(join(copyFrom, f), join(BRAND_DIR, f));
  }
  for (const [f, svg] of Object.entries(logoFiles)) writeFileSync(join(BRAND_DIR, f), svg);

  console.log(`
Done. Next:
  - Restart \`npm run dev\` to see the new brand.
  - If an owner changed the brand in Admin → Settings → Brand, those changes still win:
    use "Reset to defaults" there to fall back to this file.
  - Content pages (About, FAQ, policies) were filled in with the old name when the
    database was seeded. Edit them in Admin → Content, or reseed a demo database with
    \`npm run db:reset\` (this deletes all data).`);
}

main()
  .catch((error: unknown) => {
    console.error(`\n${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  })
  .finally(() => rl.close());
