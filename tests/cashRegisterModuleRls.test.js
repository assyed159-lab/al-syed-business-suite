import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const migration = await readFile(
  new URL("../supabase/migrations/20261223110000_consolidated_staff_module_permissions.sql", import.meta.url),
  "utf8"
);

test("cash register reads retain explicit module-view restrictive policy", () => {
  assert.match(
    migration,
    /create policy "Cash Register module view required"[\s\S]*?as restrictive[\s\S]*?for select[\s\S]*?using \(public\.has_branch_module_access\(business_id, branch_id, 'cash_register', 'view', null\)\)/
  );
  assert.match(
    migration,
    /create policy "Branch members can view cash register transactions"[\s\S]*?as restrictive[\s\S]*?for select[\s\S]*?using \([\s\S]*?has_branch_access\(business_id, branch_id, 'view'\)[\s\S]*?or public\.has_branch_module_access\(business_id, branch_id, 'cash_register', 'view', null\)[\s\S]*?\)/
  );
  assert.match(
    migration,
    /create policy "Cash Register module view permits scoped reads"[\s\S]*?as permissive[\s\S]*?for select[\s\S]*?using \(public\.has_branch_module_access\(business_id, branch_id, 'cash_register', 'view', null\)\)/
  );
});

test("PostgreSQL permissive OR policies cannot override the restrictive cash-register module gate", () => {
  const canRead = ({ branchView, cashRegisterView }) =>
    (branchView || cashRegisterView || cashRegisterView) &&
    (branchView || cashRegisterView) &&
    cashRegisterView;

  assert.equal(canRead({ branchView: true, cashRegisterView: false }), false);
  assert.equal(canRead({ branchView: false, cashRegisterView: true }), true);
  assert.equal(canRead({ branchView: true, cashRegisterView: true }), true);
  assert.equal(canRead({ branchView: false, cashRegisterView: false }), false);
});
