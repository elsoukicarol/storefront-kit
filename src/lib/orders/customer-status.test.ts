import { describe, expect, it } from "vitest";

import { customerOrderStatus, customerTimeline } from "./customer-status";

describe("customerOrderStatus", () => {
  it.each([
    [{ status: "PENDING", paymentStatus: "UNPAID" }, "Payment pending"],
    [{ status: "PENDING", paymentStatus: "AWAITING" }, "Awaiting payment"],
    [{ status: "PAID", paymentStatus: "PAID" }, "Processing"],
    [{ status: "SHIPPED", paymentStatus: "PARTIALLY_REFUNDED" }, "Shipped"],
    [{ status: "DELIVERED", paymentStatus: "PAID" }, "Delivered"],
    [{ status: "DELIVERED", paymentStatus: "REFUNDED" }, "Refunded"],
    [{ status: "CANCELLED", paymentStatus: "REFUNDED" }, "Cancelled"],
  ] as const)("%j → %s", (order, label) => {
    expect(customerOrderStatus(order).label).toBe(label);
  });
});

describe("customerTimeline", () => {
  const base = {
    createdAt: new Date("2026-01-01"),
    placedAt: new Date("2026-01-01"),
    paidAt: new Date("2026-01-01"),
    shippedAt: null,
    deliveredAt: null,
    cancelledAt: null,
  };

  it("marks completed steps", () => {
    const steps = customerTimeline({ ...base, status: "PAID" });
    expect(steps.map((s) => [s.key, s.done])).toEqual([
      ["placed", true],
      ["paid", true],
      ["shipped", false],
      ["delivered", false],
    ]);
  });

  it("ends cancelled orders at the cancellation", () => {
    const steps = customerTimeline({
      ...base,
      status: "CANCELLED",
      cancelledAt: new Date("2026-01-02"),
    });
    expect(steps.map((s) => s.key)).toEqual(["placed", "paid", "cancelled"]);
  });
});
