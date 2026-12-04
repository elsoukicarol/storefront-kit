"use server";

import { AuthError } from "next-auth";
import { refresh, updateTag } from "next/cache";
import { z } from "zod";

import {
  addressSchema,
  changePasswordSchema,
  fieldErrors,
  profileSchema,
} from "@/lib/account/schemas";
import { signIn } from "@/server/auth/auth";
import { DEMO_BLOCKED_MESSAGE, isDemoAccount } from "@/lib/demo";
import { hashPassword, verifyPassword } from "@/server/auth/password";
import { getCurrentUser } from "@/server/auth/session";
import { db } from "@/server/db";
import { isDemoMode } from "@/server/env";
import { getBrand } from "@/server/settings/brand";

import type { FormState } from "./auth";

const SIGNED_OUT: FormState = { message: "Your session has expired. Please sign in again." };

function formValues(formData: FormData, keys: readonly string[]): Record<string, string> {
  return Object.fromEntries(
    keys.map((k) => [k, typeof formData.get(k) === "string" ? (formData.get(k) as string) : ""]),
  );
}

// ───────────────────────── Profile ─────────────────────────

export async function updateProfileAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  const values = formValues(formData, ["name", "phone"]);
  const parsed = profileSchema.safeParse({
    ...values,
    marketingConsent: formData.get("marketingConsent"),
  });
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };

  const current = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: { marketingConsent: true },
  });
  const { name, phone, marketingConsent } = parsed.data;
  await db.user.update({
    where: { id: user.id },
    data: {
      name,
      phone,
      marketingConsent,
      // Record when consent was given (needed to prove it later).
      ...(marketingConsent !== current.marketingConsent
        ? { marketingConsentAt: marketingConsent ? new Date() : null }
        : {}),
    },
  });
  if (marketingConsent !== current.marketingConsent) {
    await db.newsletterSubscriber.upsert({
      where: { email: user.email },
      create: {
        email: user.email,
        source: "account",
        unsubscribedAt: marketingConsent ? null : new Date(),
      },
      update: { unsubscribedAt: marketingConsent ? null : new Date() },
    });
  }
  refresh();
  return { ok: true, message: "Your details were saved.", values };
}

export async function changePasswordAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  if (isDemoMode() && isDemoAccount(user.email)) return { message: DEMO_BLOCKED_MESSAGE };
  const parsed = changePasswordSchema.safeParse({
    currentPassword: formData.get("currentPassword") ?? "",
    newPassword: formData.get("newPassword"),
    confirmPassword: formData.get("confirmPassword"),
  });
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };

  const row = await db.user.findUniqueOrThrow({
    where: { id: user.id },
    select: { passwordHash: true },
  });
  // Accounts created with Google have no password yet; they can set one without a current one.
  if (row.passwordHash && !(await verifyPassword(parsed.data.currentPassword, row.passwordHash))) {
    return { errors: { currentPassword: "That's not your current password." } };
  }

  await db.user.update({
    where: { id: user.id },
    data: {
      passwordHash: await hashPassword(parsed.data.newPassword),
      // Sign out other devices.
      sessionVersion: { increment: 1 },
    },
  });
  // ...and sign this device back in with a fresh session.
  try {
    await signIn("credentials", {
      email: user.email,
      password: parsed.data.newPassword,
      redirect: false,
    });
  } catch (error) {
    if (!(error instanceof AuthError)) throw error;
  }
  return {
    ok: true,
    message: row.passwordHash
      ? "Password changed. You've been signed out on other devices."
      : "Password set. You can now also sign in with your email and password.",
  };
}

// ───────────────────────── Addresses ─────────────────────────

const ADDRESS_FIELDS = [
  "firstName",
  "lastName",
  "company",
  "line1",
  "line2",
  "city",
  "region",
  "postalCode",
  "country",
  "phone",
] as const;

const MAX_ADDRESSES = 20;

const idSchema = z.string().min(1).max(64);

export async function saveAddressAction(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  const values = formValues(formData, ADDRESS_FIELDS);
  const parsed = addressSchema.safeParse({
    ...values,
    isDefaultShipping: formData.get("isDefaultShipping"),
    isDefaultBilling: formData.get("isDefaultBilling"),
  });
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };

  const id = formData.get("id");
  const editingId = typeof id === "string" && id ? idSchema.parse(id) : null;
  const data = parsed.data;

  const problem = await db.$transaction(async (tx) => {
    const count = await tx.address.count({ where: { userId: user.id } });
    if (!editingId && count >= MAX_ADDRESSES) {
      return `You can save up to ${MAX_ADDRESSES} addresses. Remove one to add another.`;
    }
    if (editingId && !(await tx.address.count({ where: { id: editingId, userId: user.id } }))) {
      return "That address no longer exists.";
    }
    // The first address becomes the default for both.
    const first = !editingId && count === 0;
    const isDefaultShipping = data.isDefaultShipping || first;
    const isDefaultBilling = data.isDefaultBilling || first;
    if (isDefaultShipping) {
      await tx.address.updateMany({
        where: { userId: user.id },
        data: { isDefaultShipping: false },
      });
    }
    if (isDefaultBilling) {
      await tx.address.updateMany({
        where: { userId: user.id },
        data: { isDefaultBilling: false },
      });
    }
    const fields = { ...data, isDefaultShipping, isDefaultBilling };
    if (editingId) {
      // `userId` in the filter: users can only edit their own addresses.
      await tx.address.updateMany({ where: { id: editingId, userId: user.id }, data: fields });
    } else {
      await tx.address.create({ data: { ...fields, userId: user.id } });
    }
    return null;
  });
  if (problem) return { message: problem, values };

  refresh();
  return { ok: true, message: editingId ? "Address updated." : "Address added." };
}

export async function deleteAddressAction(id: string): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  const addressId = idSchema.parse(id);
  const address = await db.address.findFirst({ where: { id: addressId, userId: user.id } });
  if (!address) return { message: "That address no longer exists." };

  await db.$transaction(async (tx) => {
    await tx.address.delete({ where: { id: address.id } });
    // Keep a default if there are addresses left.
    const next = await tx.address.findFirst({ where: { userId: user.id }, orderBy: { id: "asc" } });
    if (next && (address.isDefaultShipping || address.isDefaultBilling)) {
      await tx.address.update({
        where: { id: next.id },
        data: {
          ...(address.isDefaultShipping ? { isDefaultShipping: true } : {}),
          ...(address.isDefaultBilling ? { isDefaultBilling: true } : {}),
        },
      });
    }
  });
  refresh();
  return { ok: true, message: "Address removed." };
}

export async function setDefaultAddressAction(
  id: string,
  kind: "shipping" | "billing",
): Promise<FormState> {
  const user = await getCurrentUser();
  if (!user) return SIGNED_OUT;
  const addressId = idSchema.parse(id);
  const field = kind === "shipping" ? "isDefaultShipping" : "isDefaultBilling";
  const owned = await db.address.count({ where: { id: addressId, userId: user.id } });
  if (!owned) return { message: "That address no longer exists." };
  await db.$transaction([
    db.address.updateMany({ where: { userId: user.id }, data: { [field]: false } }),
    db.address.update({ where: { id: addressId }, data: { [field]: true } }),
  ]);
  refresh();
  return { ok: true, message: `Default ${kind} address updated.` };
}

// ───────────────────────── Wishlist ─────────────────────────

export type WishlistResult =
  { ok: true; wishlisted: boolean } | { ok: false; reason: "signedOut" | "disabled" | "notFound" };

export async function toggleWishlistAction(productId: string): Promise<WishlistResult> {
  const [user, brand] = await Promise.all([getCurrentUser(), getBrand()]);
  if (!brand.features.wishlist) return { ok: false, reason: "disabled" };
  if (!user) return { ok: false, reason: "signedOut" };
  const id = idSchema.parse(productId);

  const existing = await db.wishlistItem.findUnique({
    where: { userId_productId: { userId: user.id, productId: id } },
  });
  if (existing) {
    await db.wishlistItem.delete({
      where: { userId_productId: { userId: user.id, productId: id } },
    });
  } else {
    const product = await db.product.count({ where: { id, status: "ACTIVE" } });
    if (!product) return { ok: false, reason: "notFound" };
    await db.wishlistItem.create({ data: { userId: user.id, productId: id } });
  }
  updateTag(`wishlist:${user.id}`);
  return { ok: true, wishlisted: !existing };
}
