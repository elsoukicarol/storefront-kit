import "server-only";

import { diffFields } from "@/lib/audit/diff";
import type { CurrencySetting } from "@/lib/settings/currencies";
import { UserFacingError } from "@/server/admin/action";
import { audit } from "@/server/audit/log";
import type { CurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { getBrand } from "@/server/settings/brand";

export type CurrencyRow = CurrencySetting & {
  /** Variants with a fixed price in this currency (instead of a converted one). */
  fixedPrices: number;
};

export async function getCurrencySettings(): Promise<CurrencyRow[]> {
  const rows = await db.currency.findMany({
    orderBy: [{ position: "asc" }, { code: "asc" }],
    include: { _count: { select: { variantPrices: true } } },
  });
  return rows.map((c) => ({
    code: c.code,
    exchangeRate: c.exchangeRate.toString(),
    rounding: c.rounding as CurrencySetting["rounding"],
    isEnabled: c.isEnabled,
    fixedPrices: c._count.variantPrices,
  }));
}

const describe = (c: Pick<CurrencySetting, "code" | "exchangeRate">, base: string) =>
  `${c.code} (1 ${base} = ${Number(c.exchangeRate)} ${c.code})`;

/** Add a currency (`isNew`) or update one. The code of an existing currency can't change. */
export async function saveCurrency(input: CurrencySetting, isNew: boolean, actor: CurrentUser) {
  const base = (await getBrand()).currency.base;
  if (input.code === base) {
    throw new UserFacingError(`${base} is the store's base currency.`, {
      code: "Prices are entered in this currency already. Choose another one.",
    });
  }
  await db.$transaction(async (tx) => {
    const before = await tx.currency.findUnique({ where: { code: input.code } });
    if (isNew && before) {
      throw new UserFacingError(`${input.code} is already on the list.`, {
        code: "Edit it in the list instead.",
      });
    }
    if (!isNew && !before) throw new UserFacingError("That currency no longer exists.");

    const data = {
      exchangeRate: input.exchangeRate,
      rounding: input.rounding,
      isEnabled: input.isEnabled,
    };
    if (before) {
      await tx.currency.update({ where: { code: input.code }, data });
    } else {
      const last = await tx.currency.aggregate({ _max: { position: true } });
      await tx.currency.create({
        data: { code: input.code, ...data, position: (last._max.position ?? -1) + 1 },
      });
    }
    await audit(
      actor,
      {
        action: before ? "settings.currency.update" : "settings.currency.create",
        entityType: "settings",
        entityId: input.code,
        summary: `${before ? "Updated" : "Added"} ${describe(input, base)}`,
        diff: before
          ? diffFields(
              {
                exchangeRate: before.exchangeRate.toString(),
                rounding: before.rounding,
                isEnabled: before.isEnabled,
              },
              data,
            )
          : null,
      },
      tx,
    );
  });
}

/** Remove a currency and its fixed prices. Orders keep the currency they were paid in. */
export async function deleteCurrency(code: string, actor: CurrentUser) {
  await db.$transaction(async (tx) => {
    const currency = await tx.currency.findUnique({
      where: { code },
      include: { _count: { select: { variantPrices: true } } },
    });
    if (!currency) return;
    await tx.currency.delete({ where: { code } }); // fixed prices cascade
    const fixed = currency._count.variantPrices;
    await audit(
      actor,
      {
        action: "settings.currency.delete",
        entityType: "settings",
        entityId: code,
        summary: `Removed ${code}${fixed ? ` and ${fixed} fixed price${fixed === 1 ? "" : "s"}` : ""}`,
      },
      tx,
    );
  });
}

/** Move a currency up or down the shoppers' list. */
export async function moveCurrency(code: string, direction: "up" | "down", actor: CurrentUser) {
  await db.$transaction(async (tx) => {
    const list = await tx.currency.findMany({
      orderBy: [{ position: "asc" }, { code: "asc" }],
      select: { code: true },
    });
    const from = list.findIndex((c) => c.code === code);
    const to = direction === "up" ? from - 1 : from + 1;
    if (from < 0 || to < 0 || to >= list.length) return;
    [list[from], list[to]] = [list[to]!, list[from]!];
    // Renumber everything: positions may have gaps or ties from older data.
    await Promise.all(
      list.map((c, position) =>
        tx.currency.update({ where: { code: c.code }, data: { position } }),
      ),
    );
    await audit(
      actor,
      {
        action: "settings.currency.move",
        entityType: "settings",
        entityId: code,
        summary: `Moved ${code} ${direction}`,
      },
      tx,
    );
  });
}
