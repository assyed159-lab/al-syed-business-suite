import test from "node:test";
import assert from "node:assert/strict";
import {
  POS_DESIGN_STORAGE_KEY,
  canSwitchPosDesign,
  normalizePosDesign,
  readPosDesign,
  writePosDesign
} from "../src/posDesignUtils.js";

test("POS design defaults safely to screenshot and only accepts classic as alternate", () => {
  assert.equal(normalizePosDesign("classic"), "classic");
  for (const value of ["", "unknown", null, undefined, "Screenshot"]) {
    assert.equal(normalizePosDesign(value), "screenshot");
  }
});

test("POS design choice can be read and persisted across refreshes", () => {
  const values = new Map([[POS_DESIGN_STORAGE_KEY, "classic"]]);
  const storage = {
    getItem: key => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value)
  };

  assert.equal(readPosDesign(storage), "classic");
  assert.equal(writePosDesign(storage, "screenshot"), true);
  assert.equal(values.get(POS_DESIGN_STORAGE_KEY), "screenshot");
  assert.equal(readPosDesign(storage), "screenshot");
});

test("POS design storage failures safely fall back without breaking checkout UI", () => {
  const storage = {
    getItem() { throw new Error("storage unavailable"); },
    setItem() { throw new Error("storage unavailable"); }
  };

  assert.equal(readPosDesign(storage), "screenshot");
  assert.equal(writePosDesign(storage, "classic"), false);
});

test("POS layout cannot be switched while any cart item is unsaved", () => {
  assert.equal(canSwitchPosDesign(0), true);
  for (const count of [1, 2, 20, -1, 0.5, NaN, "0", null]) {
    assert.equal(canSwitchPosDesign(count), false);
  }
});
