import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const entry = readFileSync(new URL("../src/main.jsx", import.meta.url), "utf8");
const boundary = readFileSync(new URL("../src/PageErrorBoundary.jsx", import.meta.url), "utf8");

test("root application is protected by a recoverable error boundary", () => {
  assert.match(entry, /import PageErrorBoundary from "\.\/PageErrorBoundary\.jsx"/);
  assert.match(entry, /<PageErrorBoundary pageName="Al Syed Business Suite"><App \/><\/PageErrorBoundary>/);
});

test("root fallback remains actionable and does not expose internal error details", () => {
  assert.match(boundary, /static getDerivedStateFromError/);
  assert.match(boundary, /role="alert"/);
  assert.match(boundary, /Try this page again/);
  assert.doesNotMatch(boundary, /error\.message|componentStack.*<pre/i);
});
