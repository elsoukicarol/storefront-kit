import { expect, test } from "@playwright/test";

import { signIn, signUp, uniqueUser, visible } from "./helpers";

const TEE = "/products/organic-cotton-tee";

async function addToCart(page: import("@playwright/test").Page, path = TEE) {
  await page.goto(path);
  await visible(page.getByRole("button", { name: "Add to cart" })).click();
  await expect(visible(page.getByRole("dialog", { name: "Your cart" }))).toBeVisible();
  await page.keyboard.press("Escape");
}

test.describe("cart", () => {
  test("guest cart survives reloads and updates quantities", async ({ page }) => {
    await page.goto(TEE);
    await visible(page.getByRole("button", { name: "Increase quantity" })).click();
    await visible(page.getByRole("button", { name: "Add to cart" })).click();
    const drawer = visible(page.getByRole("dialog", { name: "Your cart" }));
    await expect(drawer.getByTestId("cart-line")).toHaveCount(1);
    await expect(drawer).toContainText("2 items");

    await page.goto("/cart");
    const line = page.getByTestId("cart-line");
    await expect(line).toHaveCount(1);
    await line.getByRole("button", { name: /Increase quantity/ }).click();
    await expect(line.getByRole("group")).toContainText("3");

    await page.reload();
    await expect(page.getByTestId("cart-line").getByRole("group")).toContainText("3");
    await page
      .getByTestId("cart-line")
      .getByRole("button", { name: /^Remove/ })
      .click();
    await expect(visible(page.getByText("Your cart is empty."))).toBeVisible();
  });

  test("guest cart is merged into the account on sign-in", async ({ page }) => {
    const user = uniqueUser("cart");
    await signUp(page, user);
    await expect(page).toHaveURL(/\/account/);
    await addToCart(page); // saved cart: 1 tee
    await visible(page.getByRole("button", { name: "Account menu" })).click();
    await visible(page.getByRole("menuitem", { name: "Sign out" })).click();
    await expect(visible(page.getByRole("link", { name: "Sign in" }))).toBeVisible();
    await expect(page.getByTestId("cart-count")).toHaveCount(0);

    await addToCart(page, "/products/stoneware-mug"); // guest cart: 1 mug
    await signIn(page, user.email, user.password, "/sign-in?callbackUrl=/cart");
    await expect(page).toHaveURL(/\/cart$/);
    await expect(page.getByTestId("cart-line")).toHaveCount(2);
    await expect(page.getByTestId("cart-count")).toHaveText("2");
  });
});
