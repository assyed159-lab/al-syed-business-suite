// Canonical permission catalogue for the planned module/action authorization model.
// This utility is deliberately not wired to current RLS or staff assignment writes:
// those still use the legacy flat view/create/edit/delete contract.
export const PERMISSION_CATALOG = Object.freeze({
  dashboard: ["view"],
  sales: ["view", "create", "collect_payment", "discount", "create_return", "confirm_refund_payout", "create_exchange"],
  inventory: ["view", "create", "edit", "delete", "adjust_stock"],
  purchases: ["view", "create", "record_supplier_payment"],
  customers: ["view", "view_financials", "edit", "issue_store_credit", "redeem_store_credit"],
  suppliers: ["view", "create", "edit", "record_supplier_payment"],
  expenses: ["view", "create", "edit", "delete"],
  cash_register: ["view", "request_cash_in", "request_cash_out", "approve", "reject"],
  invoices: ["view", "share"],
  vouchers: ["view", "create", "edit", "delete", "redeem"],
  stock_transfers: ["view", "create", "approve"],
  reports: ["view", "export"],
  branches: ["view", "create", "edit"],
  staff: ["view", "invite", "edit_permissions", "deactivate"],
  settings: ["view", "edit"],
  backup: ["export", "restore"]
});

export function createEmptyPermissions() {
  return Object.fromEntries(
    Object.entries(PERMISSION_CATALOG).map(([module, actions]) => [
      module,
      Object.fromEntries(actions.map(action => [action, false]))
    ])
  );
}

export function normalizeModulePermissions(input) {
  const result = createEmptyPermissions();
  if (!input || typeof input !== "object" || Array.isArray(input)) return result;

  for (const [module, actions] of Object.entries(PERMISSION_CATALOG)) {
    if (!Object.hasOwn(input, module)) continue;
    const supplied = input[module];
    if (!supplied || typeof supplied !== "object" || Array.isArray(supplied)) continue;

    for (const action of actions) {
      // Only literal booleans are accepted. Missing, strings, numbers and
      // unknown keys remain denied. No legacy generic grant is auto-promoted.
      result[module][action] = Object.hasOwn(supplied, action) && supplied[action] === true;
    }
  }

  return result;
}

export function hasModulePermission(permissions, module, action) {
  if (!Object.prototype.hasOwnProperty.call(PERMISSION_CATALOG, module)) return false;
  if (!PERMISSION_CATALOG[module].includes(action)) return false;
  const normalized = normalizeModulePermissions(permissions);
  return normalized[module][action] === true;
}

export function listGrantedPermissions(permissions) {
  const normalized = normalizeModulePermissions(permissions);
  return Object.entries(normalized).flatMap(([module, actions]) =>
    Object.entries(actions)
      .filter(([, granted]) => granted)
      .map(([action]) => ({ module, action }))
  );
}

const ROLE_DEFAULT_GRANTS = Object.freeze({
  staff: [
    "dashboard.view",
    "sales.view",
    "sales.create",
    "inventory.view",
    "customers.view",
    "invoices.view"
  ],
  manager: [
    "dashboard.view",
    "sales.view",
    "sales.create",
    "sales.collect_payment",
    "sales.discount",
    "sales.create_return",
    "inventory.view",
    "inventory.create",
    "inventory.edit",
    "inventory.adjust_stock",
    "purchases.view",
    "purchases.create",
    "customers.view",
    "customers.view_financials",
    "customers.edit",
    "suppliers.view",
    "suppliers.create",
    "suppliers.edit",
    "expenses.view",
    "expenses.create",
    "cash_register.view",
    "cash_register.request_cash_in",
    "cash_register.request_cash_out",
    "invoices.view",
    "invoices.share",
    "reports.view",
    "vouchers.view",
    "vouchers.redeem",
    "stock_transfers.view",
    "stock_transfers.create"
  ]
});

// These are optional starting templates for a future permission editor, not
// grants applied to current accounts. Branch admin intentionally has no
// implicit all-access preset; sensitive powers must be explicitly reviewed.
export function createRolePermissionDefaults(role) {
  const result = createEmptyPermissions();
  const grants = ROLE_DEFAULT_GRANTS[String(role || "").toLowerCase()] || [];

  for (const grant of grants) {
    const [module, action] = grant.split(".");
    if (module && action && result[module] && Object.hasOwn(result[module], action)) {
      result[module][action] = true;
    }
  }

  return result;
}


// Preserve the legacy branch-level contract while storing the canonical
// module/action document alongside it. Legacy flags are never copied into
// module grants; missing or malformed module permissions fail closed.
export function normalizeBranchPermissions(input) {
  const source = input && typeof input === "object" && !Array.isArray(input) ? input : {};
  const legacy = Object.fromEntries(
    ["view", "create", "edit", "delete"].map(action => [
      action,
      Object.hasOwn(source, action) && source[action] === true
    ])
  );
  return {
    ...legacy,
    ...normalizeModulePermissions(source)
  };
}
