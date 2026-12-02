import { describe, expect, it } from "vitest";

import {
  can,
  checkStaffChange,
  homeFor,
  isStaffRole,
  PERMISSIONS,
  permissionsFor,
  type Permission,
  type Role,
} from "./permissions";

describe("permission matrix", () => {
  it("gives customers no admin permissions", () => {
    expect(permissionsFor("CUSTOMER")).toEqual([]);
    expect(isStaffRole("CUSTOMER")).toBe(false);
  });

  it("gives owners every permission", () => {
    expect(permissionsFor("OWNER")).toEqual([...PERMISSIONS]);
  });

  it("keeps roles nested: STAFF ⊂ ADMIN ⊂ OWNER", () => {
    for (const p of permissionsFor("STAFF")) expect(can("ADMIN", p)).toBe(true);
    for (const p of permissionsFor("ADMIN")) expect(can("OWNER", p)).toBe(true);
  });

  it.each<[Permission, Role[]]>([
    ["settings.payments", ["OWNER"]],
    ["staff.manage", ["OWNER"]],
    ["settings.manage", ["OWNER", "ADMIN"]],
    ["orders.refund", ["OWNER", "ADMIN"]],
    ["products.delete", ["OWNER", "ADMIN"]],
    ["analytics.viewProfit", ["OWNER", "ADMIN"]],
    ["marketing.manage", ["OWNER", "ADMIN"]],
    ["audit.view", ["OWNER", "ADMIN"]],
    ["orders.fulfill", ["OWNER", "ADMIN", "STAFF"]],
    ["products.write", ["OWNER", "ADMIN", "STAFF"]],
    ["reviews.moderate", ["OWNER", "ADMIN", "STAFF"]],
    ["dashboard.view", ["OWNER", "ADMIN", "STAFF"]],
  ])("%s is granted to exactly %j", (permission, roles) => {
    const granted = (["CUSTOMER", "STAFF", "ADMIN", "OWNER"] as const).filter((r) =>
      can(r, permission),
    );
    expect(granted.sort()).toEqual([...roles].sort());
  });

  it("sends staff to the admin and customers to their account", () => {
    expect(homeFor("STAFF")).toBe("/admin");
    expect(homeFor("OWNER")).toBe("/admin");
    expect(homeFor("CUSTOMER")).toBe("/account");
  });
});

describe("checkStaffChange", () => {
  const owner = { id: "o1", role: "OWNER" as const };
  const admin = { id: "a1", role: "ADMIN" as const };

  it("requires staff.manage", () => {
    const result = checkStaffChange(
      { type: "deactivate" },
      { actor: admin, target: { id: "s1", role: "STAFF", isActive: true }, activeOwnerCount: 1 },
    );
    expect(result.ok).toBe(false);
  });

  it("lets an owner change another staff member", () => {
    expect(
      checkStaffChange(
        { type: "changeRole", role: "ADMIN" },
        { actor: owner, target: { id: "s1", role: "STAFF", isActive: true }, activeOwnerCount: 1 },
      ),
    ).toEqual({ ok: true });
  });

  it("blocks changes to yourself", () => {
    const result = checkStaffChange(
      { type: "changeRole", role: "STAFF" },
      { actor: owner, target: { ...owner, isActive: true }, activeOwnerCount: 2 },
    );
    expect(result).toMatchObject({ ok: false, reason: expect.stringContaining("your own") });
  });

  it("keeps at least one active owner", () => {
    const ctx = {
      actor: owner,
      target: { id: "o2", role: "OWNER" as const, isActive: true },
      activeOwnerCount: 1,
    };
    expect(checkStaffChange({ type: "deactivate" }, ctx).ok).toBe(false);
    expect(checkStaffChange({ type: "changeRole", role: "ADMIN" }, ctx).ok).toBe(false);
    expect(checkStaffChange({ type: "deactivate" }, { ...ctx, activeOwnerCount: 2 }).ok).toBe(true);
  });
});
