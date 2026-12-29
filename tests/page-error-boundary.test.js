import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const app = readFileSync(new URL("../src/App.jsx", import.meta.url), "utf8");
const boundary = readFileSync(new URL("../src/PageErrorBoundary.jsx", import.meta.url), "utf8");

test("workspace page content is isolated by a page-keyed error boundary", () => {
  assert.match(app, /import PageErrorBoundary from "\.\/PageErrorBoundary\.jsx"/);
  assert.match(app, /<PageErrorBoundary key=\{page\} pageName=\{page\}>/);
  assert.match(app, /<\/PageErrorBoundary>/);
});

test("page render errors show a recoverable fallback without exposing diagnostics", () => {
  assert.match(boundary, /static getDerivedStateFromError/);
  assert.match(boundary, /componentDidCatch/);
  assert.match(boundary, /role="alert"/);
  assert.match(boundary, /Try this page again/);
  assert.match(boundary, /this\.props\.children/);
  assert.doesNotMatch(boundary, /error\.message|componentStack.*<pre/i);
});
