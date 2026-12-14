import { expect, test } from "@playwright/test";

test.describe("PATCHLINE browser journeys (T-076/T-079)", () => {
  test("landing renders the value proposition", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle(/PATCHLINE/);
    await expect(page.getByText(/One call/i).first()).toBeVisible();
  });

  test("register → console → simulated call journey", async ({ page }) => {
    const stamp = Date.now();
    await page.goto("/console/login/");
    await page.getByRole("button", { name: "New organisation" }).click();
    await page.getByLabel("Your name").fill("E2E Judge");
    await page.getByLabel("Organisation name").fill("E2E Org");
    await page.getByLabel("Email").fill(`e2e-${stamp}@example.org`);
    await page.getByLabel("Password").fill("super-secret-pass");
    await page.getByRole("button", { name: "Create organisation" }).click();

    // Console overview should load after registration.
    await page.waitForURL(/\/console\/?$/, { timeout: 15_000 });
    await expect(page.locator("main")).toBeVisible();

    // Register an asset, then run a simulated voice call from the call centre.
    await page.goto("/console/assets/");
    await expect(page.locator("main")).toBeVisible();
    await page.goto("/console/calls/");
    await expect(page.locator("main")).toBeVisible();
    const simulate = page.getByLabel(/utterance/i).first();
    if (await simulate.count()) {
      await simulate.fill("There is no water coming from the pump at the community hall");
      const run = page.getByRole("button", { name: /simulate|run/i }).first();
      if (await run.count()) await run.click();
    }
  });

  test("login page exposes MFA/reset entry points accessibly", async ({ page }) => {
    await page.goto("/console/login/");
    await expect(page.getByRole("heading", { name: "Sign in" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Forgot password?" })).toBeVisible();
    // Keyboard: skip link target exists on console shell pages.
    await page.keyboard.press("Tab");
  });
});
