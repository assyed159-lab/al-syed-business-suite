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
    const supplied = input[module];
    if (!supplied || typeof supplied !== "object" || Array.isArray(supplied)) continue;

    for (const action of actions) {
      // Only literal booleans are accepted. Missing, strings, numbers and
      // unknown keys remain denied. No legacy generic grant is auto-promoted.
      result[module][action] = supplied[action] === true;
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
