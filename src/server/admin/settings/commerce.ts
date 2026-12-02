import "server-only";

import Stripe from "stripe";

import { diffFields } from "@/lib/audit/diff";
import { formatPercent, leavesAPaymentMethod } from "@/lib/settings/commerce";
import type { z } from "zod";
import type {
  paymentMethodSettingSchema,
  shippingRateSchema,
  shippingZoneSchema,
  taxRateSchema,
} from "@/lib/settings/commerce";
import { UserFacingError } from "@/server/admin/action";
import { audit } from "@/server/audit/log";
import type { CurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { env, paymentProviderId } from "@/server/env";

type Zone = z.output<typeof shippingZoneSchema>;
type Rate = z.output<typeof shippingRateSchema>;
type TaxRate = z.output<typeof taxRateSchema>;
type PaymentSetting = z.output<typeof paymentMethodSettingSchema>;

// ───────────────────────── Shipping ─────────────────────────

export async function getShippingSettings() {
  return db.shippingZone.findMany({
    orderBy: [{ position: "asc" }, { name: "asc" }],
    include: { rates: { orderBy: [{ position: "asc" }, { name: "asc" }] } },
  });
}

/** Another zone already claiming an area makes matching ambiguous: refuse it. */
async function checkOverlap(zone: Zone) {
  const others = await db.shippingZone.findMany({
    where: zone.id ? { id: { not: zone.id } } : {},
    select: { name: true, areas: true },
  });
  for (const other of others) {
    const clash = zone.areas.find((a) => other.areas.includes(a));
    if (clash) {
      throw new UserFacingError(`${clash} is already in the “${other.name}” zone.`, {
        areas: `${clash} is already in the “${other.name}” zone. Each place can be in one zone only.`,
      });
    }
  }
}

export async function saveShippingZone(zone: Zone, actor: CurrentUser) {
  await checkOverlap(zone);
  return db.$transaction(async (tx) => {
    const before = zone.id
      ? await tx.shippingZone.findUnique({
          where: { id: zone.id },
          select: { name: true, areas: true },
        })
      : null;
    if (zone.id && !before) throw new UserFacingError("That zone no longer exists.");
    const saved = zone.id
      ? await tx.shippingZone.update({
          where: { id: zone.id },
          data: { name: zone.name, areas: zone.areas },
        })
      : await tx.shippingZone.create({
          data: {
            name: zone.name,
            areas: zone.areas,
            position: await tx.shippingZone.count(),
          },
        });
    await audit(
      actor,
      {
        action: zone.id ? "settings.shippingZone.update" : "settings.shippingZone.create",
        entityType: "settings",
        entityId: saved.id,
        summary: `${zone.id ? "Updated" : "Added"} shipping zone “${zone.name}”`,
        diff: before
          ? diffFields(
              { name: before.name, areas: before.areas.join(", ") },
              { name: zone.name, areas: zone.areas.join(", ") },
              ["name", "areas"],
            )
          : null,
      },
      tx,
    );
    return saved.id;
  });
}

export async function deleteShippingZone(id: string, actor: CurrentUser) {
  await db.$transaction(async (tx) => {
    const zone = await tx.shippingZone.findUnique({ where: { id }, select: { name: true } });
    if (!zone) return;
    await tx.shippingZone.delete({ where: { id } });
    await audit(
      actor,
      {
        action: "settings.shippingZone.delete",
        entityType: "settings",
        entityId: id,
        summary: `Deleted shipping zone “${zone.name}” and its rates`,
      },
      tx,
    );
  });
}

const RATE_FIELDS = [
  "name",
  "type",
  "priceCents",
  "minValue",
  "maxValue",
  "freeAboveCents",
  "isActive",
] as const;

export async function saveShippingRate(rate: Rate, actor: CurrentUser) {
  return db.$transaction(async (tx) => {
    const zone = await tx.shippingZone.findUnique({
      where: { id: rate.zoneId },
      select: { name: true, _count: { select: { rates: true } } },
    });
    if (!zone) throw new UserFacingError("That zone no longer exists.");
    const before = rate.id
      ? await tx.shippingRate.findFirst({ where: { id: rate.id, zoneId: rate.zoneId } })
      : null;
    if (rate.id && !before) throw new UserFacingError("That rate no longer exists.");
    const data = {
      name: rate.name,
      type: rate.type,
      priceCents: rate.priceCents,
      minValue: rate.minValue,
      maxValue: rate.maxValue,
      freeAboveCents: rate.freeAboveCents,
      isActive: rate.isActive,
    };
    const saved = rate.id
      ? await tx.shippingRate.update({ where: { id: rate.id }, data })
      : await tx.shippingRate.create({
          data: { ...data, zoneId: rate.zoneId, position: zone._count.rates },
        });
    await audit(
      actor,
      {
        action: rate.id ? "settings.shippingRate.update" : "settings.shippingRate.create",
        entityType: "settings",
        entityId: saved.id,
        summary: `${rate.id ? "Updated" : "Added"} shipping rate “${rate.name}” in ${zone.name}`,
        diff: before ? diffFields(before, data, RATE_FIELDS) : null,
      },
      tx,
    );
    return saved.id;
  });
}

export async function deleteShippingRate(id: string, actor: CurrentUser) {
  await db.$transaction(async (tx) => {
    const rate = await tx.shippingRate.findUnique({
      where: { id },
      select: { name: true, zone: { select: { name: true } } },
    });
    if (!rate) return;
    await tx.shippingRate.delete({ where: { id } });
    await audit(
      actor,
      {
        action: "settings.shippingRate.delete",
        entityType: "settings",
        entityId: id,
        summary: `Deleted shipping rate “${rate.name}” in ${rate.zone.name}`,
      },
      tx,
    );
  });
}

// ───────────────────────── Taxes ─────────────────────────

export async function getTaxSettings() {
  const [rates, settings] = await Promise.all([
    db.taxRate.findMany({ orderBy: [{ country: "asc" }, { region: "asc" }] }),
    db.storeSettings.findUnique({ where: { id: 1 }, select: { pricesIncludeTax: true } }),
  ]);
  return { rates, pricesIncludeTax: settings?.pricesIncludeTax ?? false };
}

export async function saveTaxRate(rate: TaxRate, actor: CurrentUser) {
  const clash = await db.taxRate.findFirst({
    where: {
      country: rate.country,
      region: rate.region,
      ...(rate.id ? { id: { not: rate.id } } : {}),
    },
    select: { name: true },
  });
  if (clash) {
    throw new UserFacingError(`There's already a rate for ${rate.region ?? rate.country}.`, {
      [rate.region ? "region" : "country"]:
        `“${clash.name}” already covers this place. Edit that rate instead.`,
    });
  }
  return db.$transaction(async (tx) => {
    const before = rate.id ? await tx.taxRate.findUnique({ where: { id: rate.id } }) : null;
    if (rate.id && !before) throw new UserFacingError("That tax rate no longer exists.");
    const data = {
      name: rate.name,
      country: rate.country,
      region: rate.region,
      rateBps: rate.rateBps,
      appliesToShipping: rate.appliesToShipping,
      isActive: rate.isActive,
    };
    const saved = rate.id
      ? await tx.taxRate.update({ where: { id: rate.id }, data })
      : await tx.taxRate.create({ data });
    await audit(
      actor,
      {
        action: rate.id ? "settings.taxRate.update" : "settings.taxRate.create",
        entityType: "settings",
        entityId: saved.id,
        summary: `${rate.id ? "Updated" : "Added"} ${rate.name} ${formatPercent(rate.rateBps)} for ${rate.region ?? rate.country}`,
        diff: before
          ? diffFields(before, data, [
              "name",
              "country",
              "region",
              "rateBps",
              "appliesToShipping",
              "isActive",
            ])
          : null,
      },
      tx,
    );
    return saved.id;
  });
}

export async function deleteTaxRate(id: string, actor: CurrentUser) {
  await db.$transaction(async (tx) => {
    const rate = await tx.taxRate.findUnique({ where: { id } });
    if (!rate) return;
    await tx.taxRate.delete({ where: { id } });
    await audit(
      actor,
      {
        action: "settings.taxRate.delete",
        entityType: "settings",
        entityId: id,
        summary: `Deleted ${rate.name} for ${rate.region ?? rate.country}`,
      },
      tx,
    );
  });
}

export async function setPricesIncludeTax(value: boolean, actor: CurrentUser) {
  await db.$transaction(async (tx) => {
    const before = await tx.storeSettings.upsert({
      where: { id: 1 },
      create: { id: 1 },
      update: {},
      select: { pricesIncludeTax: true },
    });
    if (before.pricesIncludeTax === value) return;
    await tx.storeSettings.update({ where: { id: 1 }, data: { pricesIncludeTax: value } });
    await audit(
      actor,
      {
        action: "settings.taxes.update",
        entityType: "settings",
        entityId: "taxes",
        summary: value
          ? "Prices now include tax"
          : "Prices now exclude tax (tax added at checkout)",
        diff: { pricesIncludeTax: [before.pricesIncludeTax, value] },
      },
      tx,
    );
  });
}

// ───────────────────────── Payments ─────────────────────────

const PAYMENT_DEFAULTS = {
  STRIPE: "Card / online payment",
  CASH_ON_DELIVERY: "Cash on delivery",
  BANK_TRANSFER: "Bank transfer",
} as const;

export async function getPaymentSettings() {
  const rows = await db.paymentMethodSetting.findMany({
    where: { method: { in: ["STRIPE", "CASH_ON_DELIVERY", "BANK_TRANSFER"] } },
  });
  return (Object.keys(PAYMENT_DEFAULTS) as (keyof typeof PAYMENT_DEFAULTS)[]).map((method) => {
    const row = rows.find((r) => r.method === method);
    return {
      method,
      isEnabled: row?.isEnabled ?? method === "STRIPE",
      displayName: row?.displayName ?? PAYMENT_DEFAULTS[method],
      instructions: row?.instructions ?? null,
      minOrderCents: row?.minOrderCents ?? null,
      maxOrderCents: row?.maxOrderCents ?? null,
      countries: row?.countries ?? [],
    };
  });
}

export async function savePaymentSetting(setting: PaymentSetting, actor: CurrentUser) {
  const current = await getPaymentSettings();
  const enabled = Object.fromEntries(current.map((c) => [c.method, c.isEnabled]));
  if (!leavesAPaymentMethod(enabled, setting)) {
    throw new UserFacingError("Keep at least one payment method on, or customers can't check out.");
  }
  const before = current.find((c) => c.method === setting.method)!;
  const data = {
    isEnabled: setting.isEnabled,
    displayName: setting.displayName,
    instructions: setting.instructions,
    minOrderCents: setting.minOrderCents,
    maxOrderCents: setting.maxOrderCents,
    countries: setting.countries,
  };
  await db.$transaction(async (tx) => {
    await tx.paymentMethodSetting.upsert({
      where: { method: setting.method },
      create: { method: setting.method, ...data },
      update: data,
    });
    await audit(
      actor,
      {
        action: "settings.payments.update",
        entityType: "settings",
        entityId: setting.method,
        summary: `Updated payment method “${setting.displayName}”${before.isEnabled !== setting.isEnabled ? (setting.isEnabled ? " (turned on)" : " (turned off)") : ""}`,
        diff: diffFields(
          { ...before, countries: before.countries.join(", ") },
          { ...data, countries: data.countries.join(", ") },
          [
            "isEnabled",
            "displayName",
            "instructions",
            "minOrderCents",
            "maxOrderCents",
            "countries",
          ],
        ),
      },
      tx,
    );
  });
}

export type StripeStatus =
  | { provider: "test"; productionSafe: boolean }
  | {
      provider: "stripe";
      mode: "test" | "live";
      webhookSecret: boolean;
      connection:
        | { ok: true; accountName: string | null; chargesEnabled: boolean; country: string | null }
        | { ok: false; error: string };
    };

/** Which payment provider is live, and whether Stripe answers with these keys. */
export async function checkStripe(): Promise<StripeStatus> {
  const e = env();
  if (paymentProviderId() === "test") {
    return { provider: "test", productionSafe: e.NODE_ENV !== "production" };
  }
  const key = e.STRIPE_SECRET_KEY!;
  const mode = key.startsWith("sk_live_") || key.startsWith("rk_live_") ? "live" : "test";
  try {
    const stripe = new Stripe(key, { maxNetworkRetries: 0, timeout: 8_000 });
    const account = await stripe.accounts.retrieveCurrent();
    return {
      provider: "stripe",
      mode,
      webhookSecret: !!e.STRIPE_WEBHOOK_SECRET,
      connection: {
        ok: true,
        accountName:
          account.settings?.dashboard?.display_name ?? account.business_profile?.name ?? null,
        chargesEnabled: account.charges_enabled ?? false,
        country: account.country ?? null,
      },
    };
  } catch (error) {
    return {
      provider: "stripe",
      mode,
      webhookSecret: !!e.STRIPE_WEBHOOK_SECRET,
      connection: {
        ok: false,
        error:
          error instanceof Stripe.errors.StripeAuthenticationError
            ? "Stripe rejected the secret key. Check STRIPE_SECRET_KEY."
            : "Couldn't reach Stripe. Try again in a moment.",
      },
    };
  }
}
