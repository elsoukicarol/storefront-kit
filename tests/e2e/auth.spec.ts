import { expect, test } from "@playwright/test";

import { createResetToken, signIn, signUp, uniqueUser, setClientIp, visible } from "./helpers";

test.describe("auth", () => {
  test("sign up lands in the account, sign out and back in", async ({ page }) => {
    const user = uniqueUser();
    await signUp(page, user);
    await expect(page).toHaveURL(/\/account\?welcome=1/);
    await expect(visible(page.getByRole("heading", { name: "Hi, Pat" }))).toBeVisible();
    await expect(visible(page.getByText("Please confirm your email address"))).toBeVisible();

    await visible(page.getByRole("button", { name: "Account menu" })).click();
    await visible(page.getByRole("menuitem", { name: "Sign out" })).click();
    await expect(visible(page.getByRole("link", { name: "Sign in" }))).toBeVisible();

    await signIn(page, user.email, user.password);
    await expect(page).toHaveURL(/\/account$/);
  });

  test("sign up rejects a short password and an existing email", async ({ page }) => {
    const user = uniqueUser();
    await signUp(page, { ...user, password: "short" });
    await expect(visible(page.getByText(/at least 10 characters/i)).first()).toBeVisible();

    await signUp(page, { ...user, email: "customer@example.com" });
    await expect(visible(page.getByText(/already an account with this email/))).toBeVisible();
  });

  test("wrong password shows a generic error", async ({ page }) => {
    await setClientIp(page, uniqueUser().ip);
    await page.goto("/sign-in");
    await visible(page.getByLabel("Email", { exact: true })).fill("customer@example.com");
    await visible(page.getByLabel("Password", { exact: true })).fill("definitely-wrong");
    await visible(page.getByRole("button", { name: "Sign in", exact: true })).click();
    await expect(visible(page.getByText("That email and password don't match"))).toBeVisible();
  });

  test("account pages require sign-in and return afterwards", async ({ page }) => {
    await page.goto("/account/orders");
    await expect(page).toHaveURL(/\/sign-in\?callbackUrl=%2Faccount%2Forders/);
    await visible(page.getByLabel("Email", { exact: true })).fill("customer@example.com");
    await visible(page.getByLabel("Password", { exact: true })).fill("demo-password-123");
    await visible(page.getByRole("button", { name: "Sign in", exact: true })).click();
    await expect(page).toHaveURL(/\/account\/orders$/);
  });

  test("ignores off-site callback URLs", async ({ page }) => {
    await signIn(
      page,
      "customer@example.com",
      undefined,
      "/sign-in?callbackUrl=https://evil.example",
    );
    await expect(page).toHaveURL(/localhost.*\/account$/);
  });

  test("password reset sets a new password and signs out other sessions", async ({
    page,
    browser,
  }) => {
    const user = uniqueUser("reset");
    await signUp(page, user);
    await expect(page).toHaveURL(/\/account/);

    // Asking for a reset always gives the same answer.
    const other = await browser.newContext();
    const otherPage = await other.newPage();
    await setClientIp(otherPage, uniqueUser().ip);
    await otherPage.goto("/forgot-password");
    await visible(otherPage.getByLabel("Email", { exact: true })).fill(user.email);
    await visible(otherPage.getByRole("button", { name: "Send reset link" })).click();
    await expect(
      visible(otherPage.getByText("If there's an account for that email")),
    ).toBeVisible();

    const token = await createResetToken(user.email);
    await otherPage.goto(`/reset-password?token=${token}`);
    await visible(otherPage.getByLabel("New password", { exact: true })).fill(
      "a-brand-new-password",
    );
    await visible(otherPage.getByLabel("Confirm new password")).fill("a-brand-new-password");
    await visible(otherPage.getByRole("button", { name: "Set new password" })).click();
    await expect(otherPage).toHaveURL(/\/sign-in\?reset=1/);

    // The link is single-use.
    await otherPage.goto(`/reset-password?token=${token}`);
    await expect(visible(otherPage.getByText("expired or was already used"))).toBeVisible();

    // The first browser's session was revoked.
    await page.goto("/account");
    await expect(page).toHaveURL(/\/sign-in/);
    await signIn(page, user.email, "a-brand-new-password");
    await other.close();
  });
});
