/**
 * THE RULES OF THE DOMAIN, tested as pure functions.
 *
 * No server. No database. No migration. No fixtures. Every test in this file
 * is a plain object in and an assertion out, and the whole file runs in
 * milliseconds.
 *
 * That is the return on moving the scaling and the grouping out of the route.
 * Before the split, testing "12 portions of a recipe stored for 8 doubles the
 * flour and a half" meant starting Express, migrating SQLite and seeding it.
 */
import { test, describe } from "node:test";
import assert from "node:assert/strict";
import {
  scaleFactor, scaleRecipe, buildShoppingList, findDuplicateIngredient, recipeFilter,
} from "../src/services/recipes.js";
import { asRecipeUsage } from "../src/services/ingredients.js";

/** What the data layer hands back: recipe -> lines -> ingredient. */
const pastry = {
  id: 2,
  title: "Pastry",
  servings: 8,
  minutes: 40,
  method: "Rub in, rest, roll.",
  ingredients: [
    { quantity: 250, unit: "g", note: null,
      ingredient: { name: "flour", aisle: "dry goods" } },
    { quantity: 125, unit: "g", note: "cold, diced",
      ingredient: { name: "butter", aisle: "dairy" } },
    { quantity: 1, unit: "pinch", note: null,
      ingredient: { name: "salt", aisle: "dry goods" } },
    { quantity: 2, unit: "", note: null,
      ingredient: { name: "eggs", aisle: null } },
  ],
};

// ===========================================================================
describe("scaling", () => {
  test("asking for the stored serving count changes nothing", () => {
    const r = scaleRecipe(pastry);

    assert.equal(r.servings, 8);
    assert.equal(r.ingredients[0].quantity, 250);
    assert.equal(r.ingredients[1].quantity, 125);
  });

  test("12 portions of a recipe stored for 8 is one and a half", () => {
    const r = scaleRecipe(pastry, 12);

    assert.equal(scaleFactor(8, 12), 1.5);
    assert.equal(r.servings, 12);
    assert.equal(r.ingredients[0].quantity, 375);     // 250 * 1.5
    assert.equal(r.ingredients[1].quantity, 187.5);   // 125 * 1.5
  });

  test("it rounds to two decimals, so money-like values stay readable", () => {
    // 250 / 3 = 83.3333…
    assert.equal(scaleRecipe(pastry, 8 / 3).ingredients[0].quantity, 83.33);
  });

  test("the servings count is a whole number even when the factor is not", () => {
    assert.ok(Number.isInteger(scaleRecipe(pastry, 3).servings));
  });

  test("scaling never mutates what it was given — the row is the source of truth", () => {
    const before = JSON.stringify(pastry);
    scaleRecipe(pastry, 100);

    assert.equal(JSON.stringify(pastry), before, "the input object was modified");
  });

  test("it flattens two levels, so callers never walk recipe.ingredients[].ingredient", () => {
    const line = scaleRecipe(pastry).ingredients[1];

    assert.deepEqual(line, {
      name: "butter", aisle: "dairy", quantity: 125, unit: "g", note: "cold, diced",
    });
  });

  test("a recipe fetched without its lines does not crash", () => {
    const { ingredients, ...bare } = pastry;
    assert.equal(scaleRecipe(bare).ingredients, undefined);
  });
});

// ===========================================================================
describe("the shopping list", () => {
  test("groups by aisle and scales at the same time", () => {
    const list = buildShoppingList(pastry, 16);

    assert.equal(list.recipe, "Pastry");
    assert.equal(list.servings, 16);
    assert.deepEqual(Object.keys(list.aisles).sort(), ["dairy", "dry goods", "other"]);
    assert.equal(list.aisles["dry goods"].length, 2);        // flour and salt
    assert.equal(list.aisles["dry goods"][0].quantity, 500); // 250 * 2
  });

  test("an ingredient with no aisle lands in 'other' rather than undefined", () => {
    assert.deepEqual(buildShoppingList(pastry).aisles.other,
      [{ name: "eggs", quantity: 2, unit: "" }]);
  });
});

// ===========================================================================
describe("the duplicate rule", () => {
  test("returns the name listed twice", () => {
    assert.equal(findDuplicateIngredient(
      [{ ingredient: "flour" }, { ingredient: "salt" }, { ingredient: "flour" }]), "flour");
  });

  test("returns null when every ingredient is distinct", () => {
    assert.equal(findDuplicateIngredient(
      [{ ingredient: "flour" }, { ingredient: "salt" }]), null);
  });

  test("an empty basket has no duplicate", () => {
    assert.equal(findDuplicateIngredient([]), null);
  });

  test("it reports a NAME, not a status code — the route decides that", () => {
    // The boundary, asserted: a service answers the question and nothing more.
    const answer = findDuplicateIngredient([{ ingredient: "x" }, { ingredient: "x" }]);
    assert.equal(typeof answer, "string");
  });
});

// ===========================================================================
describe("the query filter", () => {
  test("no criteria means no filter", () => {
    assert.deepEqual(recipeFilter(), {});
    assert.deepEqual(recipeFilter({}), {});
  });

  test("an ingredient name is lower-cased, because the column is", () => {
    assert.deepEqual(recipeFilter({ ingredient: "FlOuR" }),
      { ingredients: { some: { ingredient: { name: "flour" } } } });
  });

  test("maxMinutes becomes an lte, and 0 is not silently dropped", () => {
    assert.deepEqual(recipeFilter({ maxMinutes: 30 }), { minutes: { lte: 30 } });
    assert.deepEqual(recipeFilter({ maxMinutes: 0 }), { minutes: { lte: 0 } });
  });

  test("both at once", () => {
    const f = recipeFilter({ ingredient: "salt", maxMinutes: 20 });
    assert.ok(f.ingredients && f.minutes);
  });
});

// ===========================================================================
describe("ingredient usage", () => {
  test("flattens the join rows into recipes carrying their quantity", () => {
    assert.deepEqual(asRecipeUsage([
      { quantity: 1, unit: "tsp", recipe: { id: 1, title: "Carbonara", servings: 4 } },
      { quantity: 1, unit: "pinch", recipe: { id: 2, title: "Pastry", servings: 8 } },
    ]), [
      { id: 1, title: "Carbonara", servings: 4, quantity: 1, unit: "tsp" },
      { id: 2, title: "Pastry", servings: 8, quantity: 1, unit: "pinch" },
    ]);
  });
});
