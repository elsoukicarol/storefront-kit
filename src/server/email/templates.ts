import "server-only";

import {
  EMAIL_TEMPLATES,
  renderEmailCopy,
  type EditableEmailKey,
  type EmailCopy,
  type RenderedEmailCopy,
} from "@/lib/email/templates";
import { db } from "@/server/db";

export async function getEmailTemplate(
  key: EditableEmailKey,
): Promise<EmailCopy & { isEnabled: boolean; customized: boolean }> {
  const row = await db.emailTemplate.findUnique({ where: { key } });
  if (!row) return { ...EMAIL_TEMPLATES[key].defaults, isEnabled: true, customized: false };
  return {
    subject: row.subject,
    preheader: row.preheader ?? "",
    heading: row.heading,
    body: row.body,
    isEnabled: row.isEnabled || !EMAIL_TEMPLATES[key].canDisable,
    customized: true,
  };
}

/**
 * The stored (or default) copy with this email's values filled in, or null
 * when the owner turned the email off.
 */
export async function emailCopyFor(
  key: EditableEmailKey,
  vars: Record<string, string>,
): Promise<RenderedEmailCopy | null> {
  const template = await getEmailTemplate(key);
  if (!template.isEnabled) return null;
  return renderEmailCopy(template, vars);
}
