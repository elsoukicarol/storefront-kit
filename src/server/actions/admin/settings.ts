"use server";

import { refresh, updateTag } from "next/cache";
import { z } from "zod";

import { issuesByPath } from "@/lib/products/editor";
import {
  paymentMethodSettingSchema,
  shippingRateSchema,
  shippingZoneSchema,
  taxRateSchema,
} from "@/lib/settings/commerce";
import { currencySchema } from "@/lib/settings/currencies";
import { UserFacingError, withPermission, type ActionResult } from "@/server/admin/action";
import { resetBrandSettings, saveBrandSettings } from "@/server/admin/settings/brand";
import { deleteCurrency, moveCurrency, saveCurrency } from "@/server/admin/settings/currencies";
import { CATALOG_TAG } from "@/server/catalog/queries";
import { CURRENCIES_CACHE_TAG } from "@/server/currency";
import { BRAND_CACHE_TAG } from "@/server/settings/brand";
import {
  checkStripe,
  deleteShippingRate,
  deleteShippingZone,
  deleteTaxRate,
  savePaymentSetting,
  saveShippingRate,
  saveShippingZone,
  saveTaxRate,
  setPricesIncludeTax,
  type StripeStatus,
} from "@/server/admin/settings/commerce";

const idSchema = z.string().min(1).max(64);

function parse<T>(schema: z.ZodType<T, unknown>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new UserFacingError("Some fields need attention.", issuesByPath(parsed.error));
  }
  return parsed.data;
}

export async function saveShippingZoneAction(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  return withPermission("settings.manage", async (user) => {
    const id = await saveShippingZone(parse(shippingZoneSchema, input), user);
    refresh();
    return { id };
  });
}

export async function deleteShippingZoneAction(id: string): Promise<ActionResult> {
  return withPermission("settings.manage", async (user) => {
    await deleteShippingZone(parse(idSchema, id), user);
    refresh();
  });
}

export async function saveShippingRateAction(
  input: unknown,
): Promise<ActionResult<{ id: string }>> {
  return withPermission("settings.manage", async (user) => {
    const id = await saveShippingRate(parse(shippingRateSchema, input), user);
    refresh();
    return { id };
  });
}

export async function deleteShippingRateAction(id: string): Promise<ActionResult> {
  return withPermission("settings.manage", async (user) => {
    await deleteShippingRate(parse(idSchema, id), user);
    refresh();
  });
}

export async function saveTaxRateAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return withPermission("settings.manage", async (user) => {
    const id = await saveTaxRate(parse(taxRateSchema, input), user);
    refresh();
    return { id };
  });
}

export async function deleteTaxRateAction(id: string): Promise<ActionResult> {
  return withPermission("settings.manage", async (user) => {
    await deleteTaxRate(parse(idSchema, id), user);
    refresh();
  });
}

export async function setPricesIncludeTaxAction(value: boolean): Promise<ActionResult> {
  return withPermission("settings.manage", async (user) => {
    await setPricesIncludeTax(parse(z.boolean(), value), user);
    refresh();
  });
}

export async function savePaymentSettingAction(input: unknown): Promise<ActionResult> {
  return withPermission("settings.payments", async (user) => {
    await savePaymentSetting(parse(paymentMethodSettingSchema, input), user);
    refresh();
  });
}

export async function checkStripeAction(): Promise<ActionResult<StripeStatus>> {
  return withPermission("settings.payments", () => checkStripe());
}

export async function saveBrandSettingsAction(input: unknown): Promise<ActionResult> {
  return withPermission("settings.manage", async (user) => {
    await saveBrandSettings(input, user);
    updateTag(BRAND_CACHE_TAG);
    refresh();
  });
}

export async function resetBrandSettingsAction(): Promise<ActionResult> {
  return withPermission("settings.manage", async (user) => {
    await resetBrandSettings(user);
    updateTag(BRAND_CACHE_TAG);
    refresh();
  });
}

// ───────────────────────── Currencies ─────────────────────────

const currencyCodeSchema = z.string().regex(/^[A-Z]{3}$/);

export async function saveCurrencyAction(input: unknown, isNew: boolean): Promise<ActionResult> {
  return withPermission("settings.manage", async (user) => {
    await saveCurrency(parse(currencySchema, input), parse(z.boolean(), isNew), user);
    updateTag(CURRENCIES_CACHE_TAG);
    refresh();
  });
}

export async function deleteCurrencyAction(code: string): Promise<ActionResult> {
  return withPermission("settings.manage", async (user) => {
    await deleteCurrency(parse(currencyCodeSchema, code), user);
    updateTag(CURRENCIES_CACHE_TAG);
    updateTag(CATALOG_TAG); // its fixed prices are gone
    refresh();
  });
}

export async function moveCurrencyAction(
  code: string,
  direction: "up" | "down",
): Promise<ActionResult> {
  return withPermission("settings.manage", async (user) => {
    await moveCurrency(
      parse(currencyCodeSchema, code),
      parse(z.enum(["up", "down"]), direction),
      user,
    );
    updateTag(CURRENCIES_CACHE_TAG);
    refresh();
  });
}
