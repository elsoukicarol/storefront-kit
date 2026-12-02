import "server-only";

import brandConfig from "../../../../brand.config";
import { Prisma } from "@/generated/prisma/client";
import { diffFields } from "@/lib/audit/diff";
import {
  brandFormSchema,
  cleanBrandForm,
  overridesFromForm,
  type BrandForm,
} from "@/lib/brand/overrides";
import { resolveBrand } from "@/lib/brand/resolve";
import { brandOverridesSchema, brandSchema, type BrandConfig } from "@/lib/brand/schema";
import { issuesByPath } from "@/lib/products/editor";
import { UserFacingError } from "@/server/admin/action";
import { audit } from "@/server/audit/log";
import type { CurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";

export function brandDefaults(): BrandConfig {
  return brandSchema.parse(brandConfig);
}

async function storedOverrides() {
  const settings = await db.storeSettings.findUnique({
    where: { id: 1 },
    select: { brandOverrides: true },
  });
  const parsed = brandOverridesSchema.safeParse(settings?.brandOverrides ?? {});
  return parsed.success ? parsed.data : {};
}

/** Defaults, and the effective brand straight from the DB (no cache: the editor must be exact). */
export async function getBrandSettings() {
  const defaults = brandDefaults();
  const overrides = await storedOverrides();
  return { defaults, brand: resolveBrand(brandConfig, overrides).brand, overrides };
}

export async function saveBrandSettings(form: unknown, actor: CurrentUser) {
  let cleaned: unknown;
  try {
    cleaned = cleanBrandForm(form as BrandForm);
  } catch {
    throw new UserFacingError("The form was incomplete. Reload and try again.");
  }
  const parsed = brandFormSchema.safeParse(cleaned);
  if (!parsed.success) {
    throw new UserFacingError("Some fields need attention.", issuesByPath(parsed.error));
  }
  const defaults = brandDefaults();
  const before = await storedOverrides();
  const next = overridesFromForm(defaults, parsed.data, before);
  // Belt and braces: what we store must resolve without dropping anything.
  const { rejectedKeys } = resolveBrand(brandConfig, next);
  if (rejectedKeys.length > 0) {
    throw new UserFacingError(`These settings couldn't be saved: ${rejectedKeys.join(", ")}.`);
  }
  await save(before, next, actor, "Updated brand settings");
}

/** Back to brand.config.ts for everything the form edits. */
export async function resetBrandSettings(actor: CurrentUser) {
  const before = await storedOverrides();
  const next = before.currency ? { currency: before.currency } : {};
  await save(before, next, actor, "Reset brand settings to the defaults");
}

async function save(
  before: Record<string, unknown>,
  next: Record<string, unknown>,
  actor: CurrentUser,
  summary: string,
) {
  const keys = [...new Set([...Object.keys(before), ...Object.keys(next)])];
  const diff = diffFields(before, next, keys);
  await db.$transaction(async (tx) => {
    await tx.storeSettings.upsert({
      where: { id: 1 },
      create: { id: 1, brandOverrides: next as Prisma.InputJsonValue },
      update: { brandOverrides: next as Prisma.InputJsonValue },
    });
    await audit(
      actor,
      {
        action: "settings.brand",
        entityType: "settings",
        entityId: "brand",
        summary: diff ? `${summary} (${Object.keys(diff).join(", ")})` : summary,
        diff,
      },
      tx,
    );
  });
}
