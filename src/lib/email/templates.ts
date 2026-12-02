import { z } from "zod";

import { markdownToSafeHtml } from "@/lib/content/markdown";

/**
 * Editable copy for customer emails. The layout, order tables, buttons and
 * tracking details stay in the React Email templates (src/emails); the owner
 * edits the words around them: subject, preview text, heading and the opening
 * paragraphs (markdown), with {{placeholders}}.
 */

export const EDITABLE_EMAIL_KEYS = [
  "ORDER_CONFIRMATION",
  "SHIPPING_CONFIRMATION",
  "REFUND",
  "ABANDONED_CART",
] as const;
export type EditableEmailKey = (typeof EDITABLE_EMAIL_KEYS)[number];

export type EmailCopy = {
  subject: string;
  preheader: string;
  heading: string;
  body: string;
};

type Placeholder = { name: string; description: string; sample: string };

const COMMON: Placeholder[] = [
  { name: "store", description: "Your store name", sample: "Meridian Goods" },
  { name: "name", description: "The customer's name, or “there”", sample: "Jane" },
];
const ORDER: Placeholder = { name: "order", description: "Order number", sample: "#1042" };

export const EMAIL_TEMPLATES: Record<
  EditableEmailKey,
  {
    label: string;
    description: string;
    /** Shipping and refund emails are courtesy messages; the rest carry what the customer needs. */
    canDisable: boolean;
    placeholders: Placeholder[];
    defaults: EmailCopy;
  }
> = {
  ORDER_CONFIRMATION: {
    label: "Order confirmation",
    description: "Sent when an order is placed. Payment instructions and the order summary follow.",
    canDisable: false,
    placeholders: [
      ...COMMON,
      ORDER,
      { name: "total", description: "Order total", sample: "$86.00" },
    ],
    defaults: {
      subject: "Order {{order}} confirmed – thank you for shopping with {{store}}",
      preheader: "We've received your order {{order}}.",
      heading: "Thanks for your order!",
      body: "Hi {{name}}, we've received order **{{order}}** and we're getting it ready. We'll email you again when it ships.",
    },
  },
  SHIPPING_CONFIRMATION: {
    label: "Shipping confirmation",
    description: "Sent when you mark items shipped. Tracking details and items follow.",
    canDisable: true,
    placeholders: [
      ...COMMON,
      ORDER,
      { name: "carrier", description: "Carrier name", sample: "UPS" },
      { name: "tracking_number", description: "Tracking number", sample: "1Z999AA10123456784" },
    ],
    defaults: {
      subject: "Your order {{order}} is on its way",
      preheader: "Order {{order}} has shipped with {{carrier}}.",
      heading: "Good news: it's on its way!",
      body: "Hi {{name}}, order **{{order}}** has shipped with {{carrier}}.",
    },
  },
  REFUND: {
    label: "Refund",
    description:
      "Sent when you refund an order. Your note (if any) and a link to the order follow.",
    canDisable: true,
    placeholders: [
      ...COMMON,
      ORDER,
      { name: "amount", description: "Amount refunded", sample: "$24.00" },
      {
        name: "refund_timing",
        description: "When the money arrives (card refunds vs. other methods)",
        sample:
          "The money goes back to the payment method you used. Depending on your bank it can take 5–10 business days to show up.",
      },
    ],
    defaults: {
      subject: "Refund for order {{order}}",
      preheader: "We've refunded {{amount}} for order {{order}}.",
      heading: "We've refunded {{amount}}",
      body: "Hi {{name}}, we've refunded {{amount}} for order **{{order}}**. {{refund_timing}}",
    },
  },
  ABANDONED_CART: {
    label: "Abandoned cart reminder",
    description:
      "Sent once to shoppers who left checkout, when reminders are on (Abandoned checkouts). The cart items and a button back follow.",
    canDisable: false,
    placeholders: [...COMMON, { name: "subtotal", description: "Cart subtotal", sample: "$64.00" }],
    defaults: {
      subject: "You left something in your {{store}} cart",
      preheader: "Your cart is saved. Pick up where you left off.",
      heading: "Still thinking it over?",
      body: "Hi {{name}}, you started a checkout at {{store}} but didn't finish. We saved your cart, so you can pick up right where you left off.",
    },
  },
};

export function sampleVars(key: EditableEmailKey): Record<string, string> {
  return Object.fromEntries(EMAIL_TEMPLATES[key].placeholders.map((p) => [p.name, p.sample]));
}

const PLACEHOLDER = /\{\{\s*([\w.]+)\s*\}\}/g;

export function placeholdersIn(text: string): string[] {
  return [...text.matchAll(PLACEHOLDER)].map((m) => m[1]!);
}

export function emailCopySchema(key: EditableEmailKey) {
  const known = new Set(EMAIL_TEMPLATES[key].placeholders.map((p) => p.name));
  const field = (min: number, max: number, label: string) =>
    z
      .string()
      .trim()
      .min(min, `Enter ${label}.`)
      .max(max, `Keep it under ${max} characters.`)
      .superRefine((value, ctx) => {
        const unknown = placeholdersIn(value).filter((p) => !known.has(p));
        if (unknown.length > 0) {
          ctx.addIssue({
            code: "custom",
            message: `Unknown placeholder: ${unknown.map((p) => `{{${p}}}`).join(", ")}.`,
          });
        }
      });
  return z.object({
    subject: field(1, 150, "a subject"),
    preheader: field(0, 150, "preview text"),
    heading: field(1, 120, "a heading"),
    body: field(0, 5000, "the message"),
    isEnabled: z.boolean(),
  });
}

/** Plain-text fields: values go in as-is (React escapes them when rendering). */
function fillText(template: string, vars: Record<string, string>): string {
  return template.replace(PLACEHOLDER, (whole, name: string) => vars[name] ?? whole);
}

/** Markdown and HTML characters in a value are escaped so a customer's name can't add formatting. */
function escapeMarkdown(value: string): string {
  return value.replace(/[\\`*_{}[\]()#+\-.!|<>&]/g, (c) =>
    c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === "&" ? "&amp;" : `\\${c}`,
  );
}

export type RenderedEmailCopy = {
  subject: string;
  preheader: string;
  heading: string;
  /** Sanitized HTML. */
  bodyHtml: string;
};

export function renderEmailCopy(copy: EmailCopy, vars: Record<string, string>): RenderedEmailCopy {
  const escaped = Object.fromEntries(Object.entries(vars).map(([k, v]) => [k, escapeMarkdown(v)]));
  return {
    subject: fillText(copy.subject, vars).replace(/\s+/g, " ").trim(),
    preheader: fillText(copy.preheader, vars),
    heading: fillText(copy.heading, vars),
    bodyHtml: markdownToSafeHtml(fillText(copy.body, escaped)),
  };
}

/** "ORDER_CONFIRMATION" ⇄ "order-confirmation" for admin URLs. */
export function emailKeySlug(key: EditableEmailKey): string {
  return key.toLowerCase().replaceAll("_", "-");
}
export function emailKeyFromSlug(slug: string): EditableEmailKey | null {
  const key = slug.toUpperCase().replaceAll("-", "_");
  return (EDITABLE_EMAIL_KEYS as readonly string[]).includes(key)
    ? (key as EditableEmailKey)
    : null;
}
