/**
 * Public demo mode (DEMO_MODE=true). The demo is one shared store that anyone can
 * sign in to with the published demo logins, and it is reset to a clean copy every few
 * hours. Demo mode only blocks what would lock other visitors out or break the store
 * for everyone until the next reset; everything else stays usable.
 *
 * Pure and framework-free; enforced on the server (see src/server/demo.ts).
 */
import type { Permission, Role } from "@/lib/permissions/permissions";

/** One login per role, created by the seed. All on example.com, which never receives mail. */
export const DEMO_ACCOUNTS: readonly { email: string; name: string; role: Role }[] = [
  { email: "owner@example.com", name: "Olivia Owner", role: "OWNER" },
  { email: "admin@example.com", name: "Adam Admin", role: "ADMIN" },
  { email: "staff@example.com", name: "Sam Staff", role: "STAFF" },
  { email: "customer@example.com", name: "Casey Customer", role: "CUSTOMER" },
];

/**
 * Admin permissions whose actions are refused in demo mode:
 * - staff.manage: invites, role changes and deactivation could lock out the demo logins.
 * - customers.disable: deactivating customer@example.com would lock it out.
 * - settings.payments: turning off the test payment method breaks checkout for everyone.
 */
export const DEMO_BLOCKED_PERMISSIONS: ReadonlySet<Permission> = new Set<Permission>([
  "staff.manage",
  "customers.disable",
  "settings.payments",
]);

export const DEMO_BLOCKED_MESSAGE =
  "This is disabled in the public demo so the demo keeps working for everyone.";

export function isDemoAccount(email: string): boolean {
  const normalized = email.trim().toLowerCase();
  return DEMO_ACCOUNTS.some((a) => a.email === normalized);
}
