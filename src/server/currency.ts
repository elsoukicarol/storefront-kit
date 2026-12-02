import "server-only";

import { cacheLife, cacheTag } from "next/cache";
import { cookies } from "next/headers";

import { ROUNDING_RULES, type CurrencyContext, type RoundingRule } from "@/lib/money/money";
import { db } from "@/server/db";
import { getBrand } from "@/server/settings/brand";

export const CURRENCY_COOKIE = "currency";
export const CURRENCIES_CACHE_TAG = "currencies";

/** Every currency the store sells in, base currency first. */
export async function getCurrencies(): Promise<CurrencyContext[]> {
  "use cache";
  cacheTag(CURRENCIES_CACHE_TAG);
  cacheLife("hours");

  const brand = await getBrand();
  const base: CurrencyContext = {
    code: brand.currency.base,
    locale: brand.currency.locale,
    rate: 1,
    rounding: "none",
    baseCode: brand.currency.base,
  };
  const extra = await db.currency.findMany({
    where: { isEnabled: true, code: { not: brand.currency.base } },
    orderBy: [{ position: "asc" }, { code: "asc" }],
  });
  return [
    base,
    ...extra.map((c) => ({
      code: c.code,
      locale: brand.currency.locale,
      rate: Number(c.exchangeRate.toString()),
      rounding: (ROUNDING_RULES as readonly string[]).includes(c.rounding)
        ? (c.rounding as RoundingRule)
        : "none",
      baseCode: brand.currency.base,
    })),
  ];
}

/**
 * The shopper's currency: their cookie choice if the store still sells in it,
 * otherwise the base currency. Reads cookies, so call it inside <Suspense>.
 */
export async function getRequestCurrency(): Promise<CurrencyContext> {
  const [currencies, cookieStore] = await Promise.all([getCurrencies(), cookies()]);
  const wanted = cookieStore.get(CURRENCY_COOKIE)?.value;
  return currencies.find((c) => c.code === wanted) ?? currencies[0]!;
}
