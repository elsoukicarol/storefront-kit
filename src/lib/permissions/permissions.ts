/**
 * Role → permission matrix (see docs/ARCHITECTURE.md, "Roles & permissions").
 *
 * Code always asks "can this user do X?", never "is this user an ADMIN?", so the
 * matrix is the single place that decides who may do what. Pure and framework-free:
 * enforced on the server by `requirePermission()` / `adminAction()`.
 */

export const ROLES = ["CUSTOMER", "STAFF", "ADMIN", "OWNER"] as const;
export type Role = (typeof ROLES)[number];

export const PERMISSIONS = [
  "admin.access",
  "dashboard.view",
  "analytics.viewProfit",
  "reports.export",
  "products.read",
  "products.write",
  "products.import",
  "products.export",
  "products.delete",
  "inventory.adjust",
  "catalog.manage",
  "orders.read",
  "orders.fulfill",
  "orders.cancel",
  "orders.create",
  "orders.refund",
  "customers.read",
  "customers.write",
  "customers.disable",
  "customers.export",
  "reviews.moderate",
  "marketing.manage",
  "content.manage",
  "settings.manage",
  "settings.payments",
  "staff.manage",
  "audit.view",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const STAFF_PERMISSIONS = [
  "admin.access",
  "dashboard.view",
  "products.read",
  "products.write",
  "products.import",
  "products.export",
  "inventory.adjust",
  "catalog.manage",
  "orders.read",
  "orders.fulfill",
  "orders.cancel",
  "orders.create",
  "customers.read",
  "customers.write",
  "reviews.moderate",
] as const satisfies readonly Permission[];

const ADMIN_PERMISSIONS = [
  ...STAFF_PERMISSIONS,
  "analytics.viewProfit",
  "reports.export",
  "products.delete",
  "orders.refund",
  "customers.disable",
  "customers.export",
  "marketing.manage",
  "content.manage",
  "settings.manage",
  "audit.view",
] as const satisfies readonly Permission[];

const MATRIX: Record<Role, ReadonlySet<Permission>> = {
  CUSTOMER: new Set(),
  STAFF: new Set(STAFF_PERMISSIONS),
  ADMIN: new Set(ADMIN_PERMISSIONS),
  OWNER: new Set(PERMISSIONS),
};

export function can(role: Role, permission: Permission): boolean {
  return MATRIX[role].has(permission);
}

export function permissionsFor(role: Role): Permission[] {
  return PERMISSIONS.filter((p) => MATRIX[role].has(p));
}

export function isStaffRole(role: Role): boolean {
  return can(role, "admin.access");
}

/** Where to send a user after signing in when no callback URL was given. */
export function homeFor(role: Role): string {
  return isStaffRole(role) ? "/admin" : "/account";
}

// ───────────────────────── Staff changes (hard-coded guards) ─────────────────────────

export type StaffChange =
  { type: "changeRole"; role: Role } | { type: "deactivate" } | { type: "reactivate" };

export type StaffChangeContext = {
  actor: { id: string; role: Role };
  target: { id: string; role: Role; isActive: boolean };
  /** Active OWNER accounts in the store, including the target if it is one. */
  activeOwnerCount: number;
};

export type GuardResult = { ok: true } | { ok: false; reason: string };

/**
 * Rules that apply on top of the matrix when staff accounts change:
 * nobody edits their own role or status, only an OWNER grants or edits OWNER,
 * and the store always keeps at least one active OWNER.
 */
export function checkStaffChange(change: StaffChange, ctx: StaffChangeContext): GuardResult {
  const { actor, target, activeOwnerCount } = ctx;
  if (!can(actor.role, "staff.manage")) {
    return { ok: false, reason: "You don't have permission to manage staff." };
  }
  if (actor.id === target.id) {
    return { ok: false, reason: "You can't change your own role or status." };
  }
  const touchesOwner =
    target.role === "OWNER" || (change.type === "changeRole" && change.role === "OWNER");
  if (touchesOwner && actor.role !== "OWNER") {
    return { ok: false, reason: "Only an owner can grant or change the owner role." };
  }
  const removesOwner =
    target.role === "OWNER" &&
    target.isActive &&
    (change.type === "deactivate" || (change.type === "changeRole" && change.role !== "OWNER"));
  if (removesOwner && activeOwnerCount <= 1) {
    return { ok: false, reason: "The store needs at least one active owner." };
  }
  return { ok: true };
}
