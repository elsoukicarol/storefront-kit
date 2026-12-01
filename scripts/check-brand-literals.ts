/**
 * `npm run check:brand`: fails if UI code contains hardcoded brand values.
 * See scripts/lib/brand-literals.ts for the rules.
 */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

import brandConfig from "../brand.config";
import { brandStringsFrom, findViolations, type Violation } from "./lib/brand-literals";

const ROOT = join(import.meta.dirname, "..");
const SCAN_DIRS = ["src/app", "src/components"];
const EXTENSIONS = /\.(tsx?|css|mdx?)$/;
const IGNORE = /(\.test\.|\.spec\.|\/generated\/)/;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const path = join(dir, entry);
    return statSync(path).isDirectory() ? walk(path) : [path];
  });
}

async function loadBrandStrings(): Promise<string[]> {
  const strings = brandStringsFrom(brandConfig);
  // Example brands (added in /examples) are checked too, so switching brands
  // can never reveal a leftover hardcoded string.
  const examplesDir = join(ROOT, "examples");
  let examples: string[] = [];
  try {
    examples = readdirSync(examplesDir);
  } catch {
    return strings;
  }
  for (const example of examples) {
    const configPath = join(examplesDir, example, "brand.config.ts");
    try {
      const mod = (await import(configPath)) as { default: Parameters<typeof brandStringsFrom>[0] };
      strings.push(...brandStringsFrom(mod.default));
    } catch {
      // Example without a config file: nothing to add.
    }
  }
  return strings;
}

async function main() {
  const brandStrings = await loadBrandStrings();
  const files = SCAN_DIRS.flatMap((dir) => walk(join(ROOT, dir))).filter(
    (file) => EXTENSIONS.test(file) && !IGNORE.test(file),
  );

  const violations: Violation[] = files.flatMap((file) =>
    findViolations(relative(ROOT, file), readFileSync(file, "utf8"), brandStrings),
  );

  if (violations.length === 0) {
    console.log(`✓ No hardcoded brand values in ${files.length} files.`);
    return;
  }

  for (const v of violations) {
    console.error(`${v.file}:${v.line}  ${v.rule}  ${JSON.stringify(v.match)}`);
  }
  console.error(
    `\n✗ ${violations.length} hardcoded brand value(s). Use semantic theme tokens (bg-primary, text-muted-foreground…)` +
      ` and read brand strings from getBrand(). To allow a line intentionally, add a "brand-literal-ok" comment with a reason.`,
  );
  process.exit(1);
}

void main();
