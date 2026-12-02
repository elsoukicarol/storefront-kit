import "server-only";

import { render } from "react-email";

import { toEmailBrand, type EmailBrand } from "@/emails/theme";
import { env } from "@/server/env";
import { emailProvider } from "@/server/providers/email";
import { getBrand } from "@/server/settings/brand";

export async function getEmailBrand(): Promise<EmailBrand> {
  return toEmailBrand(await getBrand(), env().NEXT_PUBLIC_SITE_URL);
}

/** "Name <email@x.com>" or a bare address. */
function parseFrom(value: string, fallbackName: string): { email: string; name: string } {
  const match = /^\s*(.*?)\s*<([^>]+)>\s*$/.exec(value);
  return match
    ? { name: match[1] || fallbackName, email: match[2]! }
    : { name: fallbackName, email: value.trim() };
}

/**
 * Render a React Email template and send it. Errors are logged, not thrown: a
 * failed email must never break the request that triggered it (call this from
 * `after()` so the response doesn't wait on the mail server either).
 */
export async function sendEmail({
  to,
  subject,
  react,
}: {
  to: string;
  subject: string;
  react: React.ReactElement;
}): Promise<boolean> {
  try {
    const brand = await getBrand();
    const from = parseFrom(env().EMAIL_FROM ?? brand.contact.email, brand.name);
    const [html, text] = await Promise.all([render(react), render(react, { plainText: true })]);
    await emailProvider().send({ to, from, replyTo: brand.contact.email, subject, html, text });
    return true;
  } catch (error) {
    console.error(`[email] failed to send "${subject}"`, error);
    return false;
  }
}
