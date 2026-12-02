"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { discountInputSchema } from "@/lib/marketing/discounts";
import { issuesByPath } from "@/lib/products/editor";
import { UserFacingError, withPermission, type ActionResult } from "@/server/admin/action";
import { reminderSettingsSchema, saveReminderSettings } from "@/server/admin/marketing/abandoned";
import {
  deleteDiscount,
  saveDiscount,
  searchDiscountProducts,
  setDiscountActive,
} from "@/server/admin/marketing/discounts";
import { audit } from "@/server/audit/log";
import { sendCartReminder } from "@/server/marketing/abandoned";

const idSchema = z.string().min(1).max(64);

function parse<T>(schema: z.ZodType<T, unknown>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new UserFacingError("Some fields need attention.", issuesByPath(parsed.error));
  }
  return parsed.data;
}

// ───────────────────────── Discounts ─────────────────────────

export async function saveDiscountAction(input: unknown): Promise<ActionResult<{ id: string }>> {
  return withPermission("marketing.manage", async (user) => {
    const id = await saveDiscount(parse(discountInputSchema, input), user);
    refresh();
    return { id };
  });
}

export async function setDiscountActiveAction(
  id: string,
  isActive: boolean,
): Promise<ActionResult> {
  return withPermission("marketing.manage", async (user) => {
    await setDiscountActive(parse(idSchema, id), parse(z.boolean(), isActive), user);
    refresh();
  });
}

export async function deleteDiscountAction(id: string): Promise<ActionResult> {
  return withPermission("marketing.manage", async (user) => {
    await deleteDiscount(parse(idSchema, id), user);
  });
}

export async function searchDiscountProductsAction(
  q: string,
): Promise<ActionResult<{ id: string; title: string; status: string }[]>> {
  return withPermission("marketing.manage", async () =>
    searchDiscountProducts(parse(z.string().max(100), q)),
  );
}

// ───────────────────────── Abandoned checkouts ─────────────────────────

export async function saveReminderSettingsAction(input: unknown): Promise<ActionResult> {
  return withPermission("marketing.manage", async (user) => {
    await saveReminderSettings(parse(reminderSettingsSchema, input), user);
    refresh();
  });
}

export async function sendCartReminderAction(
  cartId: string,
): Promise<ActionResult<{ result: "sent" | "skipped" | "failed" }>> {
  return withPermission("marketing.manage", async (user) => {
    const id = parse(idSchema, cartId);
    const result = await sendCartReminder(id);
    if (result === "sent") {
      await audit(user, {
        action: "abandonedCheckout.remind",
        entityType: "cart",
        entityId: id,
        summary: "Sent an abandoned-checkout reminder",
      });
    }
    refresh();
    return { result };
  });
}
