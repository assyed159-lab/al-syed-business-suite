import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const source = readFileSync(new URL("../src/UserManagement.jsx", import.meta.url), "utf8");

test("inventory permission controls are editable and update only their nested action", () => {
  assert.match(source, /checked=\{cloudPermissions\.inventory\?\.\[permission\] === true\}/);
  assert.match(source, /inventory:\s*\{/);
  assert.match(source, /\[permission\]: event\.target\.checked/);
  assert.doesNotMatch(source, /Preview only: Inventory/);
});

test("staff assignment summary displays granted nested inventory actions", () => {
  assert.match(source, /item\.permissions\?\.inventory/);
  assert.match(source, /inventory\.\$\{key\}/);
});

test("obsolete preview warning is removed after server rollout", () => {
  assert.doesNotMatch(source, /Inventory permissions are not active yet/);
});
