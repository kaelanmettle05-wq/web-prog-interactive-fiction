import { test } from "node:test";
import assert from "node:assert/strict";
import { validateRecipe, validateLine, parseId, UNITS } from "../src/validate.js";

test("a recipe needs a title", () => {
  assert.throws(() => validateRecipe({ title: "  " }), /invalid/);
  assert.deepEqual(validateRecipe({ title: " Carbonara " }), { title: "Carbonara" });
});

test("servings and minutes must be positive integers", () => {
  for (const bad of [0, -1, 2.5, "4"]) {
    assert.throws(() => validateRecipe({ title: "x", servings: bad }), /invalid/, `${bad} should be refused`);
  }
  assert.equal(validateRecipe({ title: "x", servings: 6 }).servings, 6);
});

test("ingredient names are normalised, or you get three rows for one thing", () => {
  const forms = ["Flour", "flour ", " FLOUR"];
  const names = forms.map((f) => validateLine({ ingredient: f, quantity: 1, unit: "g" }).ingredient);

  assert.deepEqual(names, ["flour", "flour", "flour"]);
});

test("a quantity must be a number greater than zero", () => {
  for (const bad of ["200", 0, -5, NaN, Infinity]) {
    assert.throws(() => validateLine({ ingredient: "flour", quantity: bad, unit: "g" }), /invalid/,
      `${bad} should be refused`);
  }
  assert.equal(validateLine({ ingredient: "flour", quantity: 0.5, unit: "g" }).quantity, 0.5);
});

test("the unit may be omitted — that is how you count eggs", () => {
  assert.equal(validateLine({ ingredient: "eggs", quantity: 4 }).unit, "");
  assert.ok(UNITS.includes(""));
});

test("an unknown unit is refused, and the reason is in details", () => {
  // The thrown message is deliberately generic: validation collects EVERY
  // problem rather than stopping at the first, so the specifics live in
  // `details`. Asserting on err.message here would test the wrong thing.
  try {
    validateLine({ ingredient: "eggs", quantity: 4, unit: "dozen" });
    assert.fail("should have thrown");
  } catch (err) {
    assert.equal(err.status, 400);
    assert.equal(err.message, "invalid request body");
    assert.match(err.details[0], /unit must be one of/);
  }
});

test("several problems are reported together, not one per round trip", () => {
  try {
    validateLine({ ingredient: "  ", quantity: -1, unit: "dozen" });
    assert.fail("should have thrown");
  } catch (err) {
    assert.equal(err.details.length, 3);
  }
});

test("parseId refuses anything that is not a positive integer", () => {
  assert.equal(parseId("7"), 7);
  for (const bad of ["abc", "0", "-1", "1.5", ""]) {
    assert.throws(() => parseId(bad), /positive integer/, `"${bad}" should be refused`);
  }
});
