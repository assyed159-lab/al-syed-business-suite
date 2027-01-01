import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const sql=readFileSync(new URL("../supabase/migrations/20261222140000_inventory_module_permission_enforcement.sql",import.meta.url),"utf8");
const appUi=readFileSync(new URL("../src/App.jsx",import.meta.url),"utf8");
const inventoryUi=readFileSync(new URL("../src/Inventory.jsx",import.meta.url),"utf8");
test("nested inventory permissions are authoritative and literal true only",()=>{
 assert.match(sql,/jsonb_typeof\(bm\.permissions->p_module\)='object'/);
 assert.match(sql,/coalesce\(bm\.permissions #>> array\[p_module,p_action\],'false'\)='true'/);
});
test("legacy fallback only applies when module object is absent",()=>{
 assert.match(sql,/else coalesce\(bm\.permissions->>coalesce\(p_legacy_action,p_action\),'false'\)='true'/);
});
test("product price edits require an explicit server-side inventory.edit grant",()=>{
 assert.ok(sql.includes("if found then") && sql.includes("has_branch_module_access(p_business_id,p_branch_id,'inventory','edit','edit')"));
 assert.match(sql,/sale_price=p_sale_price/);
});
test("all inventory mutation RPCs enforce their own action",()=>{
 for(const action of ["create","edit","delete","adjust_stock"]) assert.ok(sql.includes("'inventory','"+action+"'"));
});
test("security definer RPC execute grants remain restricted",()=>{
 assert.match(sql,/revoke all on function public\.save_inventory_product[\s\S]*from public,anon/);
 assert.match(sql,/revoke all on function public\.archive_inventory_product[\s\S]*from public,anon/);
 assert.match(sql,/revoke all on function public\.adjust_inventory_stock[\s\S]*from public,anon/);
});

test("product reads enforce the nested inventory.view permission",()=>{
 assert.match(sql,/drop policy if exists "Branch members can view products" on public\.products/);
 assert.match(sql,/create policy "Branch members can view products"[\s\S]*has_branch_module_access\(business_id,branch_id,'inventory','view','view'\)/);
});

test("manual stock adjustment uses private transaction marker instead of client-settable GUC",()=>{
 assert.match(sql,/insert into private\.stock_movement_suppressions\(transaction_id,product_id\)[\s\S]*pg_catalog\.txid_current\(\)[\s\S]*update public\.products set quantity=target_new_quantity[\s\S]*insert into public\.stock_movements/);
 assert.doesNotMatch(sql,/set_config\(['"]al_syed\.skip_stock_movement/);
});

test("staff Inventory actions are hidden and guarded by their separate permissions",()=>{
 assert.ok(appUi.includes("canCreateInventoryProducts = isAdmin || branchPermissions.inventory?.create === true"));
 assert.ok(appUi.includes("canAdjustInventoryStock = isAdmin || branchPermissions.inventory?.adjust_stock === true"));
 assert.ok(appUi.includes("canDeleteInventoryProducts = isAdmin || branchPermissions.inventory?.delete === true"));
 assert.ok(appUi.includes("canCreateProducts={canCreateInventoryProducts}") && appUi.includes("canAdjustStock={canAdjustInventoryStock}") && appUi.includes("canDeleteProducts={canDeleteInventoryProducts}"));
 assert.ok(inventoryUi.includes("if (!editingProductId && !canCreateProducts)"));
 assert.ok(inventoryUi.includes("if (!canAdjustStock)"));
 assert.ok(inventoryUi.includes("if (!canDeleteProducts)"));
 assert.ok(inventoryUi.includes("{canCreateProducts && <button"));
 assert.ok(inventoryUi.includes("{canAdjustStock && <button"));
 assert.ok(inventoryUi.includes("{canDeleteProducts && <button"));
 assert.ok(inventoryUi.includes("if (!editingProductId && !canCreateProducts)"));
 assert.ok(inventoryUi.includes("if (!canEditProducts)"));
 assert.ok(inventoryUi.includes("{canEditProducts && <button"));

});

test("category controls match the live business-admin-only category RLS policies",()=>{
 assert.ok(appUi.includes("canManageCategories={isAdmin}"));
 assert.ok(inventoryUi.includes("canManageCategories = false"));
 assert.ok(inventoryUi.includes("if (!canManageCategories)"));
 assert.ok(inventoryUi.includes("{canManageCategories && <form onSubmit={addCategory}"));
 assert.ok(inventoryUi.includes("{canManageCategories && <button type=\"button\" onClick={() => editCategory(category)}"));
 assert.ok(inventoryUi.includes("{canManageCategories && <button type=\"button\" onClick={() => deleteCategory(category)}"));
});


test("inventory refresh ignores stale overlapping branch responses",()=>{
 assert.match(inventoryUi,/const inventoryLoadSequence = useRef\(0\)/);
 assert.match(inventoryUi,/const requestId = \+\+inventoryLoadSequence\.current/);
 assert.match(inventoryUi,/if \(requestId !== inventoryLoadSequence\.current\) return false;/);
 assert.match(inventoryUi,/inventoryLoadSequence\.current \+= 1;\s*window\.removeEventListener\("salesUpdated"/);
});
