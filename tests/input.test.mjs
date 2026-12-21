import test from "node:test";
import assert from "node:assert/strict";
import { isDoubleTap } from "../src/game/input.ts";

test("recognizes two taps on the same unit inside the time window", () => {
  assert.equal(isDoubleTap({ t: 100, type: "worker", id: 7 }, 400, "worker", 7), true);
});

test("does not combine taps on different units of the same type", () => {
  assert.equal(isDoubleTap({ t: 100, type: "worker", id: 7 }, 200, "worker", 8), false);
});

test("does not combine taps on different unit types", () => {
  assert.equal(isDoubleTap({ t: 100, type: "worker", id: 7 }, 200, "archer", 7), false);
});

test("rejects taps outside the time window or with a future timestamp", () => {
  const previous = { t: 100, type: "worker", id: 7 };
  assert.equal(isDoubleTap(previous, 480, "worker", 7), false);
  assert.equal(isDoubleTap(previous, 99, "worker", 7), false);
});

test("does not treat the first tap as a double tap", () => {
  assert.equal(isDoubleTap(null, 100, "worker", 7), false);
});
