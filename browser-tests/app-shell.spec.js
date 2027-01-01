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

async function mockStaffLogin(page, { activeBranch = true, withPosFixture = false } = {}) {
  let saleCommitted = false;
  const deviceToken = "d".repeat(64);
  const captured = { salePayload: null, deviceTokenSeenOnBranchRead: false, deviceTokenSeenOnSaleWrite: false, inventoryProductPayload: null, deviceTokenSeenOnInventoryWrite: false };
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

  await page.route("**/functions/v1/business-device-license", async route => {
    const request = route.request();
    if (request.method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: corsHeaders, body: "" });
    }
    const payload = request.postDataJSON();
    if (payload?.action === "enroll" && payload?.businessId === staffBusinessId) {
      return route.fulfill({
        status: 200,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
        body: JSON.stringify({ enrolled: true, token: deviceToken })
      });
    }
    return route.fulfill({
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      body: JSON.stringify({ error: "Unexpected device license request" })
    });
  });

  await page.route("**/rest/v1/**", async route => {
    const request = route.request();
    if (request.method() === "OPTIONS") {
      return route.fulfill({ status: 204, headers: corsHeaders, body: "" });
    }

    const path = new URL(request.url()).pathname;
    if (path.endsWith("/branches")) {
      captured.deviceTokenSeenOnBranchRead = String(request.headers()["x-client-info"] || "").includes(`device-token=${deviceToken}`);
    }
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
        inventory: { view: true, create: true, edit: false, delete: false, adjust_stock: false },
        sales: { create: true, discount: false, create_return: false, confirm_refund_payout: false, create_exchange: false }
      };
    } else if (withPosFixture && path.endsWith("/business_settings")) {
      result = [{
        business_id: staffBusinessId,
        pos_tax_enabled: false,
        pos_tax_rate: 0,
        pos_tax_label: "Tax",
        pos_tax_mode: "exclusive"
      }];
    } else if (path.endsWith("/product_categories")) {
      result = [{ id: "77000000-0000-4000-8000-000000000001", name: "Jewelry", created_at: "2026-01-01T00:00:00Z" }];
    } else if (withPosFixture && path.endsWith("/products")) {
      result = [{
        id: "75000000-0000-4000-8000-000000000001",
        business_id: staffBusinessId,
        branch_id: staffBranchId,
        name: "Synthetic Ring",
        code: "RING-001",
        barcode: "1234567890123",
        sale_price: 100,
        purchase_price: 40,
        quantity: saleCommitted ? 9 : 10,
        is_active: true,
        created_at: "2026-01-01T00:00:00Z"
      }];
    } else if (path.endsWith("/rpc/save_inventory_product")) {
      captured.deviceTokenSeenOnInventoryWrite = String(request.headers()["x-client-info"] || "").includes(`device-token=${deviceToken}`);
      captured.inventoryProductPayload = request.postDataJSON();
      result = { success: true, product: { id: captured.inventoryProductPayload?.p_product_id } };
    } else if (withPosFixture && path.endsWith("/rpc/commit_pos_sale")) {
      const body = request.postDataJSON();
      captured.deviceTokenSeenOnSaleWrite = String(request.headers()["x-client-info"] || "").includes(`device-token=${deviceToken}`);
      captured.salePayload = body?.p_payload || null;
      saleCommitted = true;
      result = {
        success: true,
        sale_id: "76000000-0000-4000-8000-000000000001",
        invoice_number: "SYN-0001",
        total: 100,
        profit: 60,
        remaining: 0,
        change_amount: 0
      };
    }

    return route.fulfill({
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
      body: JSON.stringify(result)
    });
  });

  return captured;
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
  const mock = await mockStaffLogin(page, { activeBranch: true });
  await page.goto("/al-syed-business-suite/");

  await page.getByPlaceholder("Enter your email").fill("staff@example.test");
  await page.getByPlaceholder("Enter password").fill("synthetic-password");
  await page.getByRole("button", { name: "Login" }).click();

  await expect(page.getByRole("heading", { name: "Secure Login" })).toHaveCount(0);
  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  await expect.poll(() => mock.deviceTokenSeenOnBranchRead).toBe(true);
  await expect(page.getByText("staff@example.test (Staff)")).toBeVisible();
  await expect(page.getByText("User Management")).toHaveCount(0);
  await expect(page.getByText("Settings")).toHaveCount(0);
});

test("staff POS keeps camera scanning mobile-only while checkout remains available", async ({ page }, testInfo) => {
  const mock = await mockStaffLogin(page, { activeBranch: true, withPosFixture: true });
  const dialogs = [];
  page.on("dialog", async dialog => {
    dialogs.push(dialog.message());
    await dialog.accept();
  });

  await page.goto("/al-syed-business-suite/");
  await page.getByPlaceholder("Enter your email").fill("staff@example.test");
  await page.getByPlaceholder("Enter password").fill("synthetic-password");
  await page.getByRole("button", { name: "Login" }).click();

  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  await expect.poll(() => mock.deviceTokenSeenOnBranchRead).toBe(true);
  await page.getByRole("button", { name: "Switch to point of sale" }).click();
  await expect(page.getByText("Cloud POS connected • Stock, checkout, voucher and invoice sync active.")).toBeVisible();

  const cameraButton = page.getByRole("button", { name: "Open Camera" });
  if (testInfo.project.name === "mobile-chromium") {
    await expect(cameraButton).toBeVisible();
  } else {
    await expect(cameraButton).toHaveCount(0);
  }

  await page.getByPlaceholder("Product name, item code, barcode or SKU...").fill("RING-001");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByText("Synthetic Ring").first()).toBeVisible();
  await expect(page.getByText("Cart is empty")).toHaveCount(0);

  const paymentLabel = page.getByText("Payment Received (Rs.)", { exact: true });
  await paymentLabel.locator("xpath=following-sibling::input[1]").fill("100");
  const desktopSaveButton = page.locator(".pos-desktop-save");
  const saveButton = await desktopSaveButton.isVisible()
    ? desktopSaveButton
    : page.locator(".pos-mobile-save");
  await saveButton.click();

  await expect.poll(() => mock.deviceTokenSeenOnSaleWrite).toBe(true);
  await expect.poll(() => mock.salePayload).toMatchObject({
    branch_id: staffBranchId,
    received: 100,
    items: [{ product_id: "75000000-0000-4000-8000-000000000001", quantity: 1 }]
  });
  await expect(page.getByText("Cloud sale saved. Invoice history is synced.")).toBeVisible();
  await expect(page.getByText("Cart is empty")).toBeVisible();
  expect(dialogs.some(message => message.includes("Cloud sale successfully saved!") && message.includes("SYN-0001"))).toBe(true);
});


test("staff inventory product creation carries the enrolled device token on the write RPC", async ({ page }) => {
  const mock = await mockStaffLogin(page, { activeBranch: true });
  const dialogs = [];
  page.on("dialog", async dialog => {
    dialogs.push(dialog.message());
    await dialog.accept();
  });

  await page.goto("/al-syed-business-suite/");
  await page.getByPlaceholder("Enter your email").fill("staff@example.test");
  await page.getByPlaceholder("Enter password").fill("synthetic-password");
  await page.getByRole("button", { name: "Login" }).click();

  await expect(page.getByRole("heading", { name: "Dashboard", exact: true })).toBeVisible();
  await expect.poll(() => mock.deviceTokenSeenOnBranchRead).toBe(true);
  const mobileMenuButton = page.getByRole("button", { name: "Open navigation menu" });
  if (await mobileMenuButton.isVisible()) await mobileMenuButton.click();
  await page.locator(".nav-item").filter({ hasText: "Inventory" }).click();
  await expect(page.getByRole("heading", { name: "Inventory Management" })).toBeVisible();
  await page.getByRole("button", { name: /Add New Product/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible();

  await page.getByPlaceholder("Enter product name").fill("Synthetic Test Bracelet");
  await page.getByPlaceholder("Enter unique item code").fill("BRACELET-TEST-01");
  await page.getByRole("dialog").getByLabel("Category").selectOption({ label: "Jewelry" });
  await page.getByLabel("Purchase Price (Rs.)").fill("40");
  await page.getByLabel("Sale Price (Rs.)").fill("100");
  await page.getByLabel("Opening Stock").fill("7");
  await page.getByLabel("Minimum Stock Alert Level").fill("2");
  await page.getByRole("button", { name: "+ Save Product" }).click();

  await expect.poll(() => mock.deviceTokenSeenOnInventoryWrite).toBe(true);
  await expect.poll(() => mock.inventoryProductPayload).toMatchObject({
    p_business_id: staffBusinessId,
    p_branch_id: staffBranchId,
    p_name: "Synthetic Test Bracelet",
    p_code: "BRACELET-TEST-01",
    p_category_id: "77000000-0000-4000-8000-000000000001",
    p_purchase_price: 40,
    p_sale_price: 100,
    p_minimum_stock: 2,
    p_opening_quantity: 7
  });
  await expect.poll(() => dialogs.some(message => message.includes("Product cloud database mein successfully add ho gaya!"))).toBe(true);
});
