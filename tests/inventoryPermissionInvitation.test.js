import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const source=readFileSync(new URL("../supabase/functions/invite-branch-staff/index.ts",import.meta.url),"utf8");
const migration=readFileSync(new URL("../supabase/migrations/20261222140000_inventory_module_permission_enforcement.sql",import.meta.url),"utf8");

test("staff invitation retains only supported literal-boolean inventory grants",()=>{
 assert.match(source,/const inventoryActions = \["view", "create", "edit", "delete", "adjust_stock"\]/);
 assert.match(source,/inventoryActions\.map\(\(key\) => \[key, inventoryInput\[key\] === true\]\)/);
 assert.match(source,/!Array\.isArray\(input\.permissions\.inventory\)/);
});

test("staff provisioning RPC remains service-role only",()=>{
 assert.match(migration,/auth\.role\(\).*service_role/);
 assert.match(migration,/revoke all on function public\.assign_branch_staff_membership\(uuid,uuid,uuid,text,jsonb\) from public,anon,authenticated/);
 assert.match(migration,/grant execute on function public\.assign_branch_staff_membership\(uuid,uuid,uuid,text,jsonb\) to service_role/);
});

test("nested inventory permission whitelist rejects unknown action keys",()=>{
 assert.match(migration,/where e\.key not in \('view','create','edit','delete','adjust_stock'\) or jsonb_typeof\(e\.value\)<>'boolean'/);
});

test("staff invitation accepts only the supported literal-boolean Sales grants",()=>{
 assert.match(source,/const salesActions = \["create", "discount"\]/);
 assert.match(source,/salesActions\.map\(\(key\) => \[key, salesInput\[key\] === true\]\)/);
 assert.match(source,/!Array\.isArray\(input\.permissions\.sales\)/);
});

test("staff invitation accepts only the supported financial module create grants",()=>{
 assert.match(source,/const financialModules: Record<string, string\[\]>/);
 for (const module of ["purchases","expenses","supplier_payments","customer_payments"]) {
  assert.ok(source.includes(module));
 }
 assert.match(source,/actions\.map\(\(key\) => \[key, moduleInput\[key\] === true\]\)/);
});
