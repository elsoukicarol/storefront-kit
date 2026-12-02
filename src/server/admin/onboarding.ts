import "server-only";

import { db } from "@/server/db";
import { paymentProviderId } from "@/server/env";

export type OnboardingStep = {
  id: string;
  title: string;
  description: string;
  href: string;
  done: boolean;
};

/**
 * First-run checklist for a new store. Each step is worked out from the data
 * (nothing to tick by hand), so it stays right if things change later.
 */
export async function getOnboarding(): Promise<{
  dismissed: boolean;
  steps: OnboardingStep[];
} | null> {
  const [settings, activeProducts, zonesWithRates, taxRates, offline, orders] = await Promise.all([
    db.storeSettings.findUnique({
      where: { id: 1 },
      select: { brandOverrides: true, onboardingDismissedAt: true },
    }),
    db.product.count({ where: { status: "ACTIVE" } }),
    db.shippingZone.count({ where: { rates: { some: { isActive: true } } } }),
    db.taxRate.count({ where: { isActive: true } }),
    db.paymentMethodSetting.count({
      where: { method: { in: ["CASH_ON_DELIVERY", "BANK_TRANSFER"] }, isEnabled: true },
    }),
    db.order.count({ where: { status: { not: "DRAFT" } } }),
  ]);
  const overrides = (settings?.brandOverrides ?? {}) as Record<string, unknown>;
  const branded = ["name", "logo", "colors", "fonts"].some((k) => overrides[k] !== undefined);
  const steps: OnboardingStep[] = [
    {
      id: "brand",
      title: "Make it yours",
      description: "Set your store name, logo, colors and fonts.",
      href: "/admin/settings/brand",
      done: branded,
    },
    {
      id: "products",
      title: "Add your products",
      description: "Create products by hand or import a CSV.",
      href: "/admin/products/new",
      done: activeProducts > 0,
    },
    {
      id: "shipping",
      title: "Set up shipping",
      description: "Choose where you ship and what it costs.",
      href: "/admin/settings/shipping",
      done: zonesWithRates > 0,
    },
    {
      id: "taxes",
      title: "Review taxes",
      description: "Add the tax rates you need to charge.",
      href: "/admin/settings/taxes",
      done: taxRates > 0,
    },
    {
      id: "payments",
      title: "Get paid",
      description: "Connect Stripe, or offer cash on delivery or bank transfer.",
      href: "/admin/settings/payments",
      done: paymentProviderId() === "stripe" || offline > 0,
    },
    {
      id: "order",
      title: "Place a test order",
      description: "Buy something from your store to see the whole flow.",
      href: "/",
      done: orders > 0,
    },
  ];
  return { dismissed: settings?.onboardingDismissedAt != null, steps };
}

export async function setOnboardingDismissed(dismissed: boolean) {
  await db.storeSettings.upsert({
    where: { id: 1 },
    create: { onboardingDismissedAt: dismissed ? new Date() : null },
    update: { onboardingDismissedAt: dismissed ? new Date() : null },
  });
}
