import "server-only";

import { forbidden, redirect } from "next/navigation";
import { connection } from "next/server";
import { cache } from "react";

import { can, type Permission, type Role } from "@/lib/permissions/permissions";
import { db } from "@/server/db";

import { auth } from "./auth";

/**
 * Data access layer for "who is this?". Every server component, action and route
 * handler goes through these helpers: they read the session cookie, then confirm
 * against the DB that the user still exists, is active and hasn't had their
 * sessions revoked. Cached per request with React `cache`.
 */
export type CurrentUser = {
  id: string;
  email: string;
  name: string | null;
  role: Role;
  emailVerified: boolean;
  hasPassword: boolean;
};

export const getCurrentUser = cache(async (): Promise<CurrentUser | null> => {
  // Auth.js uses crypto randomness internally; mark this as request-time work so
  // prerendering stops here instead of tripping over it.
  await connection();
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return null;
  const user = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      sessionVersion: true,
      emailVerified: true,
      passwordHash: true,
    },
  });
  if (!user || !user.isActive || user.sessionVersion !== (session.sessionVersion ?? 0)) {
    return null;
  }
  return {
    id: user.id,
    email: user.email,
    name: user.name,
    role: user.role,
    emailVerified: user.emailVerified !== null,
    hasPassword: user.passwordHash !== null,
  };
});

/** The signed-in user, or a redirect to sign-in that comes back to `returnTo`. */
export async function requireUser(returnTo: string): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) redirect(`/sign-in?callbackUrl=${encodeURIComponent(returnTo)}`);
  return user;
}

/**
 * For admin pages: signed in AND allowed. Not signed in → sign-in page;
 * signed in without the permission → 403 (forbidden.tsx).
 */
export async function requirePermission(
  permission: Permission,
  returnTo = "/admin",
): Promise<CurrentUser> {
  const user = await requireUser(returnTo);
  if (!can(user.role, permission)) forbidden();
  return user;
}

export class PermissionError extends Error {
  constructor(public readonly permission: Permission | "signedIn") {
    super(permission === "signedIn" ? "Please sign in." : "You don't have permission to do that.");
  }
}

/**
 * For server actions and route handlers, which can't render a 403 page: throws a
 * `PermissionError` the caller turns into an error result / response.
 */
export async function assertPermission(permission: Permission): Promise<CurrentUser> {
  const user = await getCurrentUser();
  if (!user) throw new PermissionError("signedIn");
  if (!can(user.role, permission)) throw new PermissionError(permission);
  return user;
}
