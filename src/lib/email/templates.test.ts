import { describe, expect, it } from "vitest";

import {
  EDITABLE_EMAIL_KEYS,
  EMAIL_TEMPLATES,
  emailCopySchema,
  emailKeyFromSlug,
  emailKeySlug,
  placeholdersIn,
  renderEmailCopy,
  sampleVars,
} from "./templates";

describe("default email copy", () => {
  it.each(EDITABLE_EMAIL_KEYS)("%s only uses its own placeholders", (key) => {
    const parsed = emailCopySchema(key).safeParse({
      ...EMAIL_TEMPLATES[key].defaults,
      isEnabled: true,
    });
    expect(parsed.success).toBe(true);
  });
});

describe("emailCopySchema", () => {
  it("rejects placeholders the email doesn't have", () => {
    const r = emailCopySchema("ABANDONED_CART").safeParse({
      ...EMAIL_TEMPLATES.ABANDONED_CART.defaults,
      heading: "Order {{order}}",
      isEnabled: true,
    });
    expect(r.error?.issues[0]?.message).toContain("{{order}}");
  });
});

describe("renderEmailCopy", () => {
  it("fills placeholders and renders the message as markdown", () => {
    const out = renderEmailCopy(
      EMAIL_TEMPLATES.ORDER_CONFIRMATION.defaults,
      sampleVars("ORDER_CONFIRMATION"),
    );
    expect(out.subject).toBe("Order #1042 confirmed – thank you for shopping with Meridian Goods");
    expect(out.bodyHtml).toContain("<strong>#1042</strong>");
    expect(out.bodyHtml).toContain("Hi Jane");
  });

  it("doesn't let a customer's name add HTML or formatting", () => {
    const out = renderEmailCopy(
      { subject: "Hi {{name}}", preheader: "", heading: "Hi {{name}}", body: "Hi {{name}}" },
      { name: "<img src=x onerror=alert(1)> **Bob**" },
    );
    expect(out.bodyHtml).not.toContain("<img");
    expect(out.bodyHtml).not.toContain("<strong>");
    expect(out.bodyHtml).toContain("**Bob**");
    // Plain-text fields are escaped by React when rendered.
    expect(out.heading).toBe("Hi <img src=x onerror=alert(1)> **Bob**");
  });

  it("keeps unknown placeholders visible", () => {
    expect(placeholdersIn("{{ a }} and {{b.c}}")).toEqual(["a", "b.c"]);
    expect(
      renderEmailCopy({ subject: "{{x}}", preheader: "", heading: "", body: "" }, {}).subject,
    ).toBe("{{x}}");
  });
});

describe("email key slugs", () => {
  it("round-trip", () => {
    for (const key of EDITABLE_EMAIL_KEYS) expect(emailKeyFromSlug(emailKeySlug(key))).toBe(key);
    expect(emailKeyFromSlug("staff-invite")).toBeNull();
  });
});
