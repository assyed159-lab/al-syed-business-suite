import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = path => readFile(new URL(path, import.meta.url), "utf8");

test("App maps the three independent Sales lifecycle grants into Returns", async () => {
  const app = await read("../src/App.jsx");
  assert.match(app, /canCreateSalesReturn = isAdmin \|\| branchPermissions\.sales\?\.create_return === true/);
  assert.match(app, /canConfirmSalesRefundPayout = isAdmin \|\| branchPermissions\.sales\?\.confirm_refund_payout === true/);
  assert.match(app, /canCreateSalesExchange = isAdmin \|\| branchPermissions\.sales\?\.create_exchange === true/);
  assert.match(app, /<Returns[^>]*canCreateReturn=\{canCreateSalesReturn\}[^>]*canConfirmRefundPayout=\{canConfirmSalesRefundPayout\}[^>]*canCreateExchange=\{canCreateSalesExchange\}/);
});

test("Returns hides unauthorized return, exchange and refund payout actions", async () => {
  const returns = await read("../src/Returns.jsx");
  assert.match(returns, /canCreateReturn = false, canConfirmRefundPayout = false, canCreateExchange = false/);
  assert.match(returns, /\{canConfirmRefundPayout && <button[^>]*>[\s\S]*?Mark as Paid/);
  assert.match(returns, /\{canCreateReturn && <button[^>]*>Cloud Return/);
  assert.match(returns, /\{canCreateExchange && <button[^>]*>Cloud Exchange/);
  assert.match(returns, /mode === "exchange" && canCreateExchange &&/);
  assert.match(returns, /mode === "return" && canCreateReturn &&/);
  assert.match(returns, /!available \|\| \(mode === "return" \? !canCreateReturn : !canCreateExchange\)/);
});

test("Returns guards sensitive handlers even if invoked without visible controls", async () => {
  const returns = await read("../src/Returns.jsx");
  assert.match(returns, /if \(!canConfirmRefundPayout\)[\s\S]*?Refund payout confirm karne ki permission nahi di gayi/);
  assert.match(returns, /if \(!canCreateReturn\)[\s\S]*?Sales return create karne ki permission nahi di gayi/);
  assert.match(returns, /if \(!canCreateExchange\)[\s\S]*?Sales exchange create karne ki permission nahi di gayi/);
});

test("Returns mode resets to the action a staff member is allowed to perform", async () => {
  const returns = await read("../src/Returns.jsx");
  assert.match(returns, /if \(mode === "return" && !canCreateReturn && canCreateExchange\) setMode\("exchange"\)/);
  assert.match(returns, /else if \(mode === "exchange" && !canCreateExchange && canCreateReturn\) setMode\("return"\)/);
});
