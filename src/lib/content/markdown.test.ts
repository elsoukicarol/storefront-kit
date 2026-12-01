import { describe, expect, it } from "vitest";

import {
  fillPlaceholders,
  markdownToSafeHtml,
  parseFrontmatter,
  sanitizeRichText,
} from "./markdown";

describe("parseFrontmatter", () => {
  it("splits frontmatter and body", () => {
    expect(parseFrontmatter('---\ntitle: "About us"\nslug: about\n---\n# Hi')).toEqual({
      data: { title: "About us", slug: "about" },
      body: "# Hi",
    });
  });

  it("returns the whole source when there is no frontmatter", () => {
    expect(parseFrontmatter("# Hi")).toEqual({ data: {}, body: "# Hi" });
  });
});

describe("fillPlaceholders", () => {
  it("replaces known paths and keeps unknown ones visible", () => {
    expect(
      fillPlaceholders("{{ store.name }} <{{contact.email}}> {{nope.x}}", {
        store: { name: "Acme" },
        contact: { email: "a@example.com" },
      }),
    ).toBe("Acme <a@example.com> {{nope.x}}");
  });
});

describe("sanitizeRichText", () => {
  it("strips scripts, event handlers and dangerous URLs", () => {
    const html = sanitizeRichText(
      '<p onclick="x()">Hi<script>alert(1)</script><a href="javascript:alert(1)">x</a><img src=x onerror=y></p>',
    );
    expect(html).toBe("<p>Hi<a>x</a></p>");
  });

  it("demotes h1 and opens external links safely", () => {
    expect(
      sanitizeRichText('<h1>T</h1><a href="https://example.com">e</a><a href="/faq">f</a>'),
    ).toBe(
      '<h2>T</h2><a href="https://example.com" target="_blank" rel="noopener noreferrer">e</a><a href="/faq">f</a>',
    );
  });

  it("converts markdown", () => {
    expect(markdownToSafeHtml("## Shipping\n\n- **Fast**")).toBe(
      "<h2>Shipping</h2>\n<ul>\n<li><strong>Fast</strong></li>\n</ul>\n",
    );
  });
});
