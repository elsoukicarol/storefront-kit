"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";

import { bannerInputSchema, menuInputSchema, pageInputSchema } from "@/lib/content/admin";
import { EDITABLE_EMAIL_KEYS, emailCopySchema } from "@/lib/email/templates";
import { issuesByPath } from "@/lib/products/editor";
import { UserFacingError, withPermission, type ActionResult } from "@/server/admin/action";
import {
  deleteBanner,
  deletePage,
  moveBanner,
  saveBanner,
  saveMenu,
  savePage,
} from "@/server/admin/content/service";
import {
  renderEmailPreview,
  resetEmailTemplate,
  saveEmailTemplate,
  sendTestEmail,
} from "@/server/admin/content/emails";
import { setOnboardingDismissed } from "@/server/admin/onboarding";
import { CONTENT_TAG } from "@/server/catalog/queries";

const idSchema = z.string().min(1).max(64);

function parse<T>(schema: z.ZodType<T, unknown>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new UserFacingError("Some fields need attention.", issuesByPath(parsed.error));
  }
  return parsed.data;
}

export async function dismissOnboardingAction(): Promise<ActionResult> {
  return withPermission("settings.manage", async () => {
    await setOnboardingDismissed(true);
    refresh();
  });
}

export async function savePageAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return withPermission("content.manage", async (user) => {
    const { id, slugs } = await savePage(parse(pageInputSchema, input), user);
    updateTag(CONTENT_TAG);
    for (const slug of slugs) updateTag(`page:${slug}`);
    refresh();
    return { id };
  });
}

export async function deletePageAction(id: string): Promise<ActionResult> {
  return withPermission("content.manage", async (user) => {
    const slug = await deletePage(parse(idSchema, id), user);
    updateTag(CONTENT_TAG);
    updateTag(`page:${slug}`);
  });
}

export async function saveBannerAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return withPermission("content.manage", async (user) => {
    const id = await saveBanner(parse(bannerInputSchema, input), user);
    updateTag(CONTENT_TAG);
    refresh();
    return { id };
  });
}

export async function moveBannerAction(id: string, direction: string): Promise<ActionResult> {
  return withPermission("content.manage", async (user) => {
    await moveBanner(parse(idSchema, id), parse(z.enum(["up", "down"]), direction), user);
    updateTag(CONTENT_TAG);
    refresh();
  });
}

export async function deleteBannerAction(id: string): Promise<ActionResult> {
  return withPermission("content.manage", async (user) => {
    await deleteBanner(parse(idSchema, id), user);
    updateTag(CONTENT_TAG);
  });
}

export async function saveMenuAction(input: unknown): Promise<ActionResult> {
  return withPermission("content.manage", async (user) => {
    await saveMenu(parse(menuInputSchema, input), user);
    updateTag(CONTENT_TAG);
    refresh();
  });
}

const emailKeySchema = z.enum(EDITABLE_EMAIL_KEYS);

function parseEmail(key: unknown, input: unknown) {
  const k = parse(emailKeySchema, key);
  return { key: k, copy: parse(emailCopySchema(k), input) };
}

export async function saveEmailTemplateAction(key: string, input: unknown): Promise<ActionResult> {
  return withPermission("content.manage", async (user) => {
    const { key: k, copy } = parseEmail(key, input);
    await saveEmailTemplate(k, copy, user);
    refresh();
  });
}

export async function resetEmailTemplateAction(key: string): Promise<ActionResult> {
  return withPermission("content.manage", async (user) => {
    await resetEmailTemplate(parse(emailKeySchema, key), user);
    refresh();
  });
}

export async function previewEmailAction(
  key: string,
  input: unknown,
): Promise<ActionResult<{ subject: string; html: string }>> {
  return withPermission("content.manage", async () => {
    const { key: k, copy } = parseEmail(key, input);
    const { subject, html } = await renderEmailPreview(k, copy);
    return { subject, html };
  });
}

export async function sendTestEmailAction(
  key: string,
  input: unknown,
): Promise<ActionResult<{ to: string }>> {
  return withPermission("content.manage", async (user) => {
    const { key: k, copy } = parseEmail(key, input);
    if (!(await sendTestEmail(k, copy, user))) {
      throw new UserFacingError("The test email couldn't be sent. Check the email settings.");
    }
    return { to: user.email };
  });
}
