import "server-only";

import type { Permission } from "@/lib/permissions/permissions";
import { assertPermission, PermissionError, type CurrentUser } from "@/server/auth/session";

/**
 * Guard for admin route handlers (uploads, CSV import/export). Server actions
 * get CSRF protection from Next.js; route handlers don't, so state-changing
 * requests must come from our own origin. Then the usual permission check.
 */
export async function guardAdminRequest(
  request: Request,
  permission: Permission,
): Promise<{ user: CurrentUser } | { response: Response }> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    const origin = request.headers.get("origin");
    const host = request.headers.get("x-forwarded-host") ?? request.headers.get("host");
    if (!origin || !host || new URL(origin).host !== host) {
      return { response: Response.json({ error: "Cross-site request refused." }, { status: 403 }) };
    }
  }
  try {
    return { user: await assertPermission(permission) };
  } catch (error) {
    if (error instanceof PermissionError) {
      const status = error.permission === "signedIn" ? 401 : 403;
      return { response: Response.json({ error: error.message }, { status }) };
    }
    throw error;
  }
}
