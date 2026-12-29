import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

for (const path of ["src/Sales.jsx", "src/SalesClassic.jsx"]) {
  const source = readFileSync(new URL("../" + path, import.meta.url), "utf8");
  test(path + " blocks new checkout until tax settings are verified", () => {
    assert.match(source, /if \(!retrySnapshot && \(!taxSettingsLoaded \|\| taxSettingsError\)\)/);
    assert.match(source, /setTaxSettingsError\("Business tax settings could not be verified/);
    assert.match(source, /taxSettingsReloadToken/);
    assert.match(source, /Boolean\(taxSettingsError\)/);
    assert.match(source, /businessSettingsUpdated/);
  });
}

for (const path of ["src/Sales.jsx", "src/SalesClassic.jsx"]) {
  const source = readFileSync(new URL("../" + path, import.meta.url), "utf8");
  test(path + " passes entered non-positive tender amounts to validation instead of silently dropping them", () => {
    assert.match(source, /\.filter\(entry => String\(entry\.amount \?\? ""\)\.trim\(\) !== ""\)/);
    assert.doesNotMatch(source, /\.filter\(entry => entry\.amount > 0\)/);
  });
}
