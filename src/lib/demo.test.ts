import { describe, expect, it } from "vitest";

import { DEMO_ACCOUNTS, DEMO_BLOCKED_PERMISSIONS, isDemoAccount } from "./demo";
import { can, PERMISSIONS, ROLES } from "./permissions/permissions";

describe("demo mode rules", () => {
  it("has one demo login per role", () => {
    expect(DEMO_ACCOUNTS.map((a) => a.role).sort()).toEqual([...ROLES].sort());
  });

  it("recognises demo accounts whatever the case or spacing", () => {
    expect(isDemoAccount("owner@example.com")).toBe(true);
    expect(isDemoAccount("  Customer@Example.com ")).toBe(true);
    expect(isDemoAccount("someone@example.com")).toBe(false);
  });

  it("only blocks real permissions", () => {
    for (const permission of DEMO_BLOCKED_PERMISSIONS) {
      expect(PERMISSIONS).toContain(permission);
    }
  });

  it("leaves the main admin journeys usable for the demo owner", () => {
    for (const permission of [
      "products.write",
      "orders.fulfill",
      "orders.refund",
      "settings.manage",
      "content.manage",
    ] as const) {
      expect(can("OWNER", permission)).toBe(true);
      expect(DEMO_BLOCKED_PERMISSIONS.has(permission)).toBe(false);
    }
  });
});
