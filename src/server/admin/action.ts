import "server-only";

import { DEMO_BLOCKED_MESSAGE, DEMO_BLOCKED_PERMISSIONS } from "@/lib/demo";
import type { Permission } from "@/lib/permissions/permissions";
import { assertPermission, PermissionError, type CurrentUser } from "@/server/auth/session";
import { isDemoMode } from "@/server/env";

/**
 * Result every admin server action returns. Actions never throw to the client:
 * the UI shows `error` in a toast, or `fieldErrors` next to inputs.
 */
export type ActionResult<T = undefined> =
  | ({ ok: true } & ([T] extends [undefined | void] ? { data?: undefined } : { data: T }))
  | { ok: false; error: string; fieldErrors?: Record<string, string> };

/** An expected failure with a message that is safe to show the user. */
export class UserFacingError extends Error {
  constructor(
    message: string,
    public readonly fieldErrors?: Record<string, string>,
  ) {
    super(message);
  }
}

/**
 * Permission check + error mapping around an admin action. The permission is
 * checked on the server on every call, whatever the UI shows or hides.
 */
export async function withPermission<T>(
  permission: Permission,
  fn: (user: CurrentUser) => Promise<T>,
): Promise<ActionResult<T>> {
  try {
    const user = await assertPermission(permission);
    if (isDemoMode() && DEMO_BLOCKED_PERMISSIONS.has(permission)) {
      throw new UserFacingError(DEMO_BLOCKED_MESSAGE);
    }
    const data = await fn(user);
    return { ok: true, data } as ActionResult<T>;
  } catch (error) {
    if (error instanceof PermissionError || error instanceof UserFacingError) {
      return {
        ok: false,
        error: error.message,
        fieldErrors: error instanceof UserFacingError ? error.fieldErrors : undefined,
      };
    }
    console.error("[admin action]", error);
    return { ok: false, error: "Something went wrong. Please try again." };
  }
}
