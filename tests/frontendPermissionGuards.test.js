import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const inventory = read("../src/Inventory.jsx");
const customers = read("../src/Customers.jsx");
const suppliers = read("../src/Suppliers.jsx");
const cashRegister = read("../src/CashRegister.jsx");
const sales = read("../src/Sales.jsx");

test("inventory mutation handlers enforce their module actions before cloud calls", () => {
  assert.match(inventory, /function updateProductQty\(product\)\s*\{\s*if \(!canAdjustStock\) return;/);
  assert.match(inventory, /function addStock\(product\)\s*\{\s*if \(!canAdjustStock\) return;/);
  assert.match(inventory, /async function addProduct\(e\)\s*\{\s*e\.preventDefault\(\);\s*if \(editingProductId \? !canEditProduct : !canCreateProduct\) return;/);
  assert.match(inventory, /async function deleteProduct\(id\)\s*\{\s*if \(!canDeleteProduct\) return;/);
});

test("inventory category management handlers remain business-admin-only", () => {
  assert.match(inventory, /async function addCategory\(e\)\s*\{\s*e\.preventDefault\(\);\s*if \(!isAdmin\) return;/);
  assert.match(inventory, /async function editCategory\(oldName\)\s*\{\s*if \(!isAdmin\) return;/);
  assert.match(inventory, /async function deleteCategory\(name\)\s*\{\s*if \(!isAdmin\) return;/);
});

test("customer mutation handlers recheck create, edit, payment and credit grants", () => {
  assert.match(customers, /const saveCustomer = async \(event\) => \{\s*event\.preventDefault\(\);\s*if \(editingId \? !canEditCustomer : !canCreateCustomer\) return;/);
  assert.match(customers, /const collectCustomerPayment = async \(sale\) => \{\s*if \(!canCollectPayment\) return;/);
  assert.match(customers, /const issueCustomerCredit = async \(\) => \{\s*if \(!canIssueCredit\) return;/);
  assert.match(customers, /const applyCreditToInvoice = async \(sale, credit\) => \{\s*if \(!canRedeemCredit\) return;/);
});

test("supplier mutation handlers recheck create, edit, delete and payment grants", () => {
  assert.match(suppliers, /const recordSupplierPayment = async \(\) => \{\s*if \(!canRecordSupplierPayment\) return;/);
  assert.match(suppliers, /const saveSupplier = async \(\) => \{\s*if \(editingId \? !canEditSupplier : !canCreateSupplier\) return;/);
  assert.match(suppliers, /const removeSupplier = async summary => \{\s*if \(!canDeleteSupplier\) return;/);
});


test("cash register handlers enforce request-specific, delegated close-day and admin-only permissions", () => {
  assert.match(cashRegister, /async function submitRequest\(event\)\s*\{\s*event\.preventDefault\(\);\s*if \(type === "cash_in" \? !canRequestCashIn : !canRequestCashOut\) return;/);
  assert.match(cashRegister, /async function review\(row, status\)\s*\{\s*if \(!isAdmin\) return;/);
  assert.match(cashRegister, /const canCloseDay = isAdmin \|\| hasModulePermission\(permissions, "cash_register", "close_day"\)/);\n  assert.match(cashRegister, /async function submitDailyClosing\(event\)\s*\{\s*event\.preventDefault\(\);\s*if \(!canCloseDay\) return;/);\n  assert.match(cashRegister, /\{canCloseDay && \([\s\S]*?Daily Closing & Variance/);
  assert.match(cashRegister, /async function submitOpeningBalance\(event\)\s*\{\s*event\.preventDefault\(\);\s*if \(!isAdmin\) return;/);
});


test("POS voucher redemption handler checks the explicit voucher permission", () => {
  assert.match(sales, /function applyVoucher\(\)\s*\{\s*if \(!canRedeemVoucher\) return;/);
});
