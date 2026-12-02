import "server-only";

import { normalizeTags } from "@/lib/customers/csv";
import { UserFacingError } from "@/server/admin/action";
import { audit } from "@/server/audit/log";
import type { CurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";

async function findCustomer(id: string) {
  const user = await db.user.findUnique({
    where: { id },
    select: { id: true, email: true, role: true, isActive: true, tags: true },
  });
  if (!user) throw new UserFacingError("That customer no longer exists.");
  return user;
}

export async function addCustomerNote(customerId: string, body: string, actor: CurrentUser) {
  await findCustomer(customerId);
  await db.customerNote.create({ data: { customerId, authorId: actor.id, body } });
}

/** Staff remove their own notes; admins can remove anyone's. */
export async function deleteCustomerNote(noteId: string, actor: CurrentUser) {
  const note = await db.customerNote.findUnique({
    where: { id: noteId },
    select: { authorId: true },
  });
  if (!note) return;
  if (note.authorId !== actor.id && actor.role === "STAFF") {
    throw new UserFacingError("You can only delete your own notes.");
  }
  await db.customerNote.delete({ where: { id: noteId } });
}

export async function setCustomerTags(customerId: string, tags: string[], actor: CurrentUser) {
  const customer = await findCustomer(customerId);
  const next = normalizeTags(tags);
  await db.$transaction(async (tx) => {
    await tx.user.update({ where: { id: customerId }, data: { tags: next } });
    await audit(
      actor,
      {
        action: "customer.tags",
        entityType: "customer",
        entityId: customerId,
        summary: `Changed tags for ${customer.email}`,
        diff: { tags: [customer.tags.join(", "), next.join(", ")] },
      },
      tx,
    );
  });
  return next;
}

/**
 * Disable (or re-enable) a customer account. A disabled account can't sign
 * in, and its current sessions end at once. Their orders are untouched.
 */
export async function setCustomerActive(customerId: string, active: boolean, actor: CurrentUser) {
  const customer = await findCustomer(customerId);
  if (customer.role !== "CUSTOMER") {
    throw new UserFacingError("Staff accounts are managed on the Staff page.");
  }
  if (customer.isActive === active) return;
  await db.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: customerId },
      data: { isActive: active, ...(active ? {} : { sessionVersion: { increment: 1 } }) },
    });
    await audit(
      actor,
      {
        action: active ? "customer.enable" : "customer.disable",
        entityType: "customer",
        entityId: customerId,
        summary: `${active ? "Re-enabled" : "Disabled"} the account of ${customer.email}`,
        diff: { isActive: [!active, active] },
      },
      tx,
    );
  });
}
