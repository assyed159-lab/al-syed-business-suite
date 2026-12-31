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


const staffBusinessId = "71000000-0000-4000-8000-000000000001";
const staffBranchId = "72000000-0000-4000-8000-000000000001";
const staffUserId = "73000000-0000-4000-8000-000000000001";

async function mockStaffLogin(page, { activeBranch = true } = {}) {
  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Headers": "apikey, authorization, content-type, x-client-info, prefer, range",
    "Access-Control-Allow-Methods": "GET, POST, PATCH, DELETE, OPTIONS",
    "Access-Control-Max-Age": "86400"
  };

  await page.route("**/auth/v1/**", async route => {
    const request = route.request();
    if (request.method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: corsHeaders, body: "" });
    }
    const path = new URL(request.url()).pathname;
    if (path.endsWith("/token")) {
      return route.fulfill({
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({
          access_token: "synthetic-staff-access-token",
          refresh_token: "synthetic-staff-refresh-token",
          expires_in: 3600,
          token_type: "bearer",
          user: {
            id: staffUserId,
            email: "staff@example.test",
            app_metadata: {},
            user_metadata: {}
          }
        })
      });
    }
    if (path.endsWith("/logout")) {
      return route.fulfill({ status: 204, headers: corsHeaders, body: "" });
    }
    return route.fulfill({ status: 404, headers: corsHeaders, body: "" });
  });

  await page.route("**/rest/v1/**", async route => {
    const request = route.request();
    if (request.method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: corsHeaders, body: "" });
    }

    const path = new URL(request.url()).pathname;
    let result = [];

    if (path.endsWith("/business_members")) {
      result = [{ business_id: staffBusinessId, role: "staff" }];
    } else if (path.endsWith("/business_group_members")) {
      result = [];
    } else if (path.endsWith("/businesses")) {
      result = [{ id: staffBusinessId, name: "Synthetic Staff Shop", group_id: "74000000-0000-4000-8000-000000000001" }];
    } else if (path.endsWith("/rpc/has_active_branch_membership_for_business")) {
      result = activeBranch;
    } else if (path.endsWith("/branches")) {
      result = [{
        id: staffBranchId,
        business_id: staffBusinessId,
        name: "Main Branch",
        code: "MAIN",
        is_default: true,
        is_active: true,
        created_at: "2026-01-01T00:00:00Z"
      }];
    } else if (path.endsWith("/rpc/get_current_branch_permissions")) {
      result = {
        inventory: { view: true, create: false, edit: false, delete: false, adjust_stock: false },
        sales: { create: true, discount: false, create_return: false, confirm_refund_payout: false, create_exchange: false }
      };
    }

    return route.fulfill({
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      body: JSON.stringify(result)
    });
  });
}

test("staff login is rejected when no active branch assignment exists", async ({ page }) => {
  await mockStaffLogin(page, { activeBranch: false });
  await page.goto("/al-syed-business-suite/");

  await page.getByPlaceholder("Enter your email").fill("staff@example.test");
  await page.getByPlaceholder("Enter password").fill("synthetic-password");
  await page.getByRole("button", { name: "Login" }).click();

  await expect(page.getByText("Is staff account ke liye koi active branch assignment nahi mili.")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Secure Login" })).toBeVisible();
  const savedSession = await page.evaluate(() => localStorage.getItem("alsyed_suite_supabase_session"));
  expect(savedSession).toBeNull();
});

test("staff with an active branch reaches the restricted workspace", async ({ page }) => {
  await mockStaffLogin(page, { activeBranch: true });
  await page.goto("/al-syed-business-suite/");

  await page.getByPlaceholder("Enter your email").fill("staff@example.test");
  await page.getByPlaceholder("Enter password").fill("synthetic-password");
  await page.getByRole("button", { name: "Login" }).click();

  await expect(page.getByRole("heading", { name: "Secure Login" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  await expect(page.getByText("staff@example.test (Staff)")).toBeVisible();
  await expect(page.getByText("User Management")).toHaveCount(0);
  await expect(page.getByText("Settings")).toHaveCount(0);
});
