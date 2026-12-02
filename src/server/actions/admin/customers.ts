"use server";

import { refresh } from "next/cache";
import { z } from "zod";

import { UserFacingError, withPermission, type ActionResult } from "@/server/admin/action";
import {
  addCustomerNote,
  deleteCustomerNote,
  setCustomerActive,
  setCustomerTags,
} from "@/server/admin/customers/service";

const idSchema = z.string().min(1).max(64);

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const parsed = schema.safeParse(value);
  if (!parsed.success)
    throw new UserFacingError(parsed.error.issues[0]?.message ?? "Invalid request.");
  return parsed.data;
}

export async function addCustomerNoteAction(
  customerId: string,
  body: unknown,
): Promise<ActionResult> {
  return withPermission("customers.write", async (user) => {
    const text = parse(
      z
        .string()
        .trim()
        .min(1, "Write a note first.")
        .max(2_000, "Keep notes under 2,000 characters."),
      body,
    );
    await addCustomerNote(parse(idSchema, customerId), text, user);
    refresh();
  });
}

export async function deleteCustomerNoteAction(noteId: string): Promise<ActionResult> {
  return withPermission("customers.write", async (user) => {
    await deleteCustomerNote(parse(idSchema, noteId), user);
    refresh();
  });
}

export async function setCustomerTagsAction(
  customerId: string,
  tags: unknown,
): Promise<ActionResult<{ tags: string[] }>> {
  return withPermission("customers.write", async (user) => {
    const next = await setCustomerTags(
      parse(idSchema, customerId),
      parse(z.array(z.string().max(100)).max(50, "Use at most 30 tags."), tags),
      user,
    );
    refresh();
    return { tags: next };
  });
}

export async function setCustomerActiveAction(
  customerId: string,
  active: boolean,
): Promise<ActionResult> {
  return withPermission("customers.disable", async (user) => {
    await setCustomerActive(parse(idSchema, customerId), parse(z.boolean(), active), user);
    refresh();
  });
}
