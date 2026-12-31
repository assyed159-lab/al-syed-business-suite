import { test, expect } from "@playwright/test";

test("application shell renders without runtime errors and fits the viewport", async ({ page }) => {
  const pageErrors = [];
  page.on("pageerror", error => pageErrors.push(error.message));

  await page.goto("/al-syed-business-suite/");
  await expect(page).toHaveTitle("Al Syed Business Suite");
  await expect(page.getByRole("heading", { name: "Secure Login" })).toBeVisible();
  await expect(page.getByPlaceholder("Enter your email")).toBeVisible();
  await expect(page.getByPlaceholder("Enter password")).toBeVisible();

  const logo = page.getByAltText("Al Syed Group logo");
  await expect(logo).toBeVisible();
  await expect.poll(() => logo.evaluate(image => image.complete && image.naturalWidth > 0)).toBe(true);

  const dimensions = await page.evaluate(() => ({
    viewport: document.documentElement.clientWidth,
    content: document.documentElement.scrollWidth
  }));
  expect(dimensions.content).toBeLessThanOrEqual(dimensions.viewport + 1);
  expect(pageErrors).toEqual([]);
});

test("password visibility control toggles without submitting the login form", async ({ page }) => {
  await page.goto("/al-syed-business-suite/");
  const password = page.getByPlaceholder("Enter password");
  await expect(password).toHaveAttribute("type", "password");

  await page.getByRole("button", { name: "Show or hide password" }).click();
  await expect(password).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Show or hide password" }).click();
  await expect(password).toHaveAttribute("type", "password");
});

test("Contact Us opens from login and returns safely to the login screen", async ({ page }) => {
  await page.goto("/al-syed-business-suite/");
  await page.getByRole("button", { name: "Contact Us / Support" }).click();

  await expect(page.getByRole("heading", { name: "Contact Us" })).toBeVisible();
  await expect(page.getByText("03257967143").first()).toBeVisible();
  await expect(page.getByText("alsyedbusinesssuite@gmail.com").first()).toBeVisible();
  await expect(page.getByPlaceholder("Enter your name")).toBeVisible();

  await page.getByRole("button", { name: "Back to Login" }).click();
  await expect(page.getByRole("heading", { name: "Secure Login" })).toBeVisible();
});

test("PWA manifest is served with the GitHub Pages base path", async ({ request }) => {
  const response = await request.get("/al-syed-business-suite/manifest.webmanifest");
  expect(response.ok()).toBeTruthy();
  const manifest = await response.json();
  expect(manifest.start_url).toBe("/al-syed-business-suite/");
  expect(manifest.scope).toBe("/al-syed-business-suite/");
});
