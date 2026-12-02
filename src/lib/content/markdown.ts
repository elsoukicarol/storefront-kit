import { marked } from "marked";
import sanitizeHtml from "sanitize-html";

/**
 * Content pipeline for default copy (/content/*.md) and rich text:
 *   markdown (+ {{placeholders}}) → HTML → sanitized HTML.
 * Everything rendered with dangerouslySetInnerHTML must pass through
 * `sanitizeRichText` first.
 */

export type Frontmatter = Record<string, string>;

/** Minimal frontmatter: a leading `---` block of `key: value` lines. */
export function parseFrontmatter(source: string): { data: Frontmatter; body: string } {
  const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?/.exec(source);
  if (!match) return { data: {}, body: source };
  const data: Frontmatter = {};
  for (const line of match[1]!.split(/\r?\n/)) {
    const index = line.indexOf(":");
    if (index <= 0) continue;
    const key = line.slice(0, index).trim();
    const value = line
      .slice(index + 1)
      .trim()
      .replace(/^(["'])(.*)\1$/, "$2");
    if (key) data[key] = value;
  }
  return { data, body: source.slice(match[0].length) };
}

/**
 * Replace {{path.to.value}} with values from `vars`, so default copy can say
 * "{{store.name}}" and stay correct after a rebrand. Unknown placeholders are
 * left as-is (and therefore visible) rather than silently removed.
 */
export function fillPlaceholders(template: string, vars: Record<string, unknown>): string {
  return template.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (whole, path: string) => {
    const value = path.split(".").reduce<unknown>((acc, key) => {
      return acc && typeof acc === "object" ? (acc as Record<string, unknown>)[key] : undefined;
    }, vars);
    return typeof value === "string" || typeof value === "number" ? String(value) : whole;
  });
}

const ALLOWED_TAGS = [
  "h2",
  "h3",
  "h4",
  "p",
  "br",
  "hr",
  "strong",
  "em",
  "s",
  "u",
  "code",
  "pre",
  "blockquote",
  "ul",
  "ol",
  "li",
  "a",
  "table",
  "thead",
  "tbody",
  "tr",
  "th",
  "td",
];

export function sanitizeRichText(html: string): string {
  return sanitizeHtml(html, {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: { a: ["href", "title", "target", "rel"] },
    allowedSchemes: ["http", "https", "mailto", "tel"],
    transformTags: {
      // h1 belongs to the page title; demote headings inside rich text.
      h1: "h2",
      a: (tagName, attribs) => {
        const external = /^https?:\/\//.test(attribs.href ?? "");
        return {
          tagName,
          attribs: external
            ? { ...attribs, target: "_blank", rel: "noopener noreferrer" }
            : attribs,
        };
      },
    },
  });
}

export function markdownToSafeHtml(markdown: string): string {
  const html = marked.parse(markdown, { async: false, gfm: true });
  return sanitizeRichText(html);
}
