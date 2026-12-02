import { expect, test } from "@playwright/test";

import { signIn, signUp, uniqueUser, visible } from "./helpers";

test.describe("account", () => {
  test("address book: validation, add, default and remove", async ({ page }) => {
    const user = uniqueUser("addr");
    await signUp(page, user);
    await expect(page).toHaveURL(/\/account/);
    await page.goto("/account/addresses");

    // No addresses yet, so the form is already open.
    await visible(page.getByLabel("First name")).fill("Pat");
    await visible(page.getByLabel("Last name")).fill("Tester");
    await visible(page.getByLabel("Country")).selectOption("US");
    await visible(page.getByLabel("Address", { exact: true })).fill("1 Market St");
    await visible(page.getByLabel("City")).fill("San Francisco");
    await visible(page.getByLabel("Postal code")).fill("94105");
    await visible(page.getByRole("button", { name: "Add address" })).click();
    await expect(visible(page.getByText("Choose a state or province."))).toBeVisible();

    await visible(page.getByLabel("State")).selectOption("US-CA");
    await visible(page.getByRole("button", { name: "Add address" })).click();
    const cards = page.getByTestId("address-card");
    await expect(cards).toHaveCount(1);
    await expect(cards.first()).toContainText("San Francisco, California, 94105");
    await expect(cards.first()).toContainText("Default shipping");

    await visible(page.getByRole("button", { name: "Add address" })).click();
    await visible(page.getByLabel("First name")).fill("Pat");
    await visible(page.getByLabel("Last name")).fill("Tester");
    await visible(page.getByLabel("Country")).selectOption("DE");
    await visible(page.getByLabel("Address", { exact: true })).fill("Torstraße 1");
    await visible(page.getByLabel("City")).fill("Berlin");
    await visible(page.getByLabel("Postal code")).fill("10119");
    await visible(page.getByRole("button", { name: "Add address" })).click();
    await expect(cards).toHaveCount(2);

    const berlin = cards.filter({ hasText: "Berlin" });
    await berlin.getByRole("button", { name: "Make default shipping" }).click();
    await expect(berlin).toContainText("Default shipping");
    await berlin.getByRole("button", { name: "Remove" }).click();
    await expect(cards).toHaveCount(1);
    // The remaining address takes over as default.
    await expect(cards.first()).toContainText("Default shipping");
  });

  test("order history and order detail", async ({ page }) => {
    await signIn(page, "customer@example.com", undefined, "/sign-in?callbackUrl=/account/orders");
    const orders = page
      .getByTestId("order-list")
      .getByRole("listitem")
      .filter({
        has: visible(page.getByRole("link", { name: /View order/ })),
      });
    await expect(orders.first()).toBeVisible();
    await orders
      .first()
      .getByRole("link", { name: /View order/ })
      .click();
    await expect(visible(page.getByRole("heading", { name: /^Order #\d+$/ }))).toBeVisible();
    await expect(visible(page.getByRole("heading", { name: "Summary" }))).toBeVisible();
  });

  test("another customer's order is not found", async ({ page }) => {
    const user = uniqueUser("peek");
    await signUp(page, user);
    await expect(page).toHaveURL(/\/account/);
    await page.goto("/account/orders/1001");
    await expect(visible(page.getByRole("heading", { name: "Page not found" }))).toBeVisible();
  });

  test("profile updates are saved", async ({ page }) => {
    const user = uniqueUser("profile");
    await signUp(page, user);
    await expect(page).toHaveURL(/\/account/);
    await page.goto("/account/profile");
    await visible(page.getByLabel("Name")).fill("Pat Renamed");
    await visible(page.getByRole("button", { name: "Save changes" })).click();
    await expect(visible(page.getByText("Your details were saved."))).toBeVisible();
    await page.goto("/account");
    await expect(visible(page.getByRole("heading", { name: "Hi, Pat" }))).toBeVisible();
  });
});
