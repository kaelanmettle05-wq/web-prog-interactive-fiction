/**
 * THE ROUTES, over real HTTP, with NO DATABASE.
 *
 * This is the capability the layering buys, and it is worth looking at the
 * `fakeRecipeData` object below before reading the tests: forty lines of plain
 * JavaScript stand in for Prisma, SQLite, the migration and the seed.
 *
 * Before the split this file could not exist. The routes spoke Prisma, so the
 * only way to test them was to start a database — which meant these tests
 * would have been slow, order-dependent, and impossible to run on a machine
 * that could not reach Prisma's engine download.
 *
 * What is covered here is the WIRING: that a missing recipe is a 404, that a
 * duplicate ingredient is a 400 naming the ingredient, that the right status
 * code comes back. The arithmetic is NOT re-tested — services.test.js does
 * that, faster and with better failure messages.
 */
import { test, describe, before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";

import { createApp } from "../src/app.js";
import { createRecipeService } from "../src/services/recipes.js";
import { createIngredientService } from "../src/services/ingredients.js";

// ---------------------------------------------------------------- the fakes
const CARBONARA = {
  id: 1, title: "Carbonara", servings: 4, minutes: 25, method: "Off the heat.",
  ingredients: [
    { quantity: 200, unit: "g", note: null,
      ingredient: { name: "spaghetti", aisle: "dry goods" } },
    { quantity: 1, unit: "tsp", note: null,
      ingredient: { name: "salt", aisle: "dry goods" } },
  ],
};

let recipes;        // id -> recipe, rebuilt before each test
let calls;          // what the routes asked the data layer to do

const fakeRecipeData = {
  listWithCounts: async (where) => [...recipes.values()]
    .filter((r) => !where.minutes || r.minutes <= where.minutes.lte)
    .map((r) => ({ ...r, _count: { ingredients: r.ingredients.length } })),
  findWithLines: async (id) => recipes.get(id) ?? null,
  exists: async (id) => (recipes.has(id) ? { id } : null),
  createWithLines: async (data, lines) => {
    const created = {
      id: 99, ...data,
      ingredients: lines.map((l) => ({
        quantity: l.quantity, unit: l.unit, note: l.note ?? null,
        ingredient: { name: l.ingredient, aisle: null },
      })),
    };
    recipes.set(99, created);
    return created;
  },
  update: async (id, patch) => ({ ...recipes.get(id), ...patch }),
  remove: async (id) => { calls.push(`remove ${id}`); recipes.delete(id); },
  setLine: async (id) => recipes.get(id),
  removeLine: async (recipeId, ingredientId) => {
    calls.push(`removeLine ${recipeId}/${ingredientId}`);
  },
};

const fakeIngredientData = {
  listWithCounts: async () => [
    { id: 7, name: "salt", aisle: "dry goods", _count: { usedIn: 2 } },
  ],
  findByName: async (name) => (name === "salt" ? { id: 7, name: "salt" } : null),
  linesFor: async () => [
    { quantity: 1, unit: "tsp", recipe: { id: 1, title: "Carbonara", servings: 4 } },
  ],
  remove: async (id) => { calls.push(`removeIngredient ${id}`); },
};

// ---------------------------------------------------------------- the server
let server;
let base;

before(async () => {
  const app = createApp({
    recipes: createRecipeService(fakeRecipeData, fakeIngredientData),
    ingredients: createIngredientService(fakeIngredientData),
  });

  server = app.listen(0);                    // 0 = any free port
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(() => server.close());

// Every test starts from the same data. Without this, a test that deletes the
// carbonara would break whichever test happens to run after it.
beforeEach(() => {
  recipes = new Map([[1, structuredClone(CARBONARA)]]);
  calls = [];
});

const call = async (method, path, body) => {
  const res = await fetch(base + path, {
    method,
    headers: body === undefined ? undefined : { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: text ? JSON.parse(text) : null };
};

// ===========================================================================
describe("reading recipes", () => {
  test("GET /api/recipes answers with a count per recipe", async () => {
    const res = await call("GET", "/api/recipes");

    assert.equal(res.status, 200);
    assert.equal(res.body[0].ingredientCount, 2);
    assert.equal(res.body[0]._count, undefined, "the Prisma shape should not leak out");
  });

  test("GET /api/recipes/1 returns the flattened recipe", async () => {
    const res = await call("GET", "/api/recipes/1");

    assert.equal(res.status, 200);
    assert.equal(res.body.ingredients[0].name, "spaghetti");
    assert.equal(res.body.ingredients[0].quantity, 200);
  });

  test("?servings=8 scales it on the way out", async () => {
    const res = await call("GET", "/api/recipes/1?servings=8");

    assert.equal(res.body.servings, 8);
    assert.equal(res.body.ingredients[0].quantity, 400);
  });

  test("a recipe that is not there is a 404", async () => {
    assert.equal((await call("GET", "/api/recipes/404")).status, 404);
  });

  test("a non-numeric id is a 400, not a 500", async () => {
    assert.equal((await call("GET", "/api/recipes/abc")).status, 400);
  });

  test("?servings=0 and ?servings=-2 are 400s naming the field", async () => {
    for (const bad of ["0", "-2", "two"]) {
      const res = await call("GET", `/api/recipes/1?servings=${bad}`);
      assert.equal(res.status, 400, `servings=${bad}`);
      assert.match(res.body.error, /servings/);
    }
  });
});

// ===========================================================================
describe("the shopping list", () => {
  test("comes back grouped by aisle", async () => {
    const res = await call("GET", "/api/recipes/1/shopping-list?servings=8");

    assert.equal(res.status, 200);
    assert.equal(res.body.servings, 8);
    assert.equal(res.body.aisles["dry goods"].length, 2);
  });

  test("for a missing recipe it is a 404, not an empty list", async () => {
    assert.equal((await call("GET", "/api/recipes/404/shopping-list")).status, 404);
  });
});

// ===========================================================================
describe("writing", () => {
  test("POST returns 201 and the created recipe", async () => {
    const res = await call("POST", "/api/recipes", {
      title: "Bread", servings: 2,
      ingredients: [{ ingredient: "flour", quantity: 500, unit: "g" }],
    });

    assert.equal(res.status, 201);
    assert.equal(res.body.title, "Bread");
    assert.equal(res.body.ingredients[0].name, "flour");
  });

  test("the same ingredient twice is a 400 that NAMES it", async () => {
    const res = await call("POST", "/api/recipes", {
      title: "Odd", servings: 2,
      ingredients: [
        { ingredient: "flour", quantity: 1, unit: "g" },
        { ingredient: "flour", quantity: 2, unit: "g" },
      ],
    });

    assert.equal(res.status, 400);
    assert.match(res.body.error, /flour/);
  });

  test("PUT on a missing recipe is a 404 before anything is written", async () => {
    const res = await call("PUT", "/api/recipes/404/ingredients/salt",
      { quantity: 2, unit: "tsp" });

    assert.equal(res.status, 404);
    assert.deepEqual(calls, [], "nothing should have been written");
  });

  test("DELETE a line answers 204 and asks the data layer for the right pair", async () => {
    const res = await call("DELETE", "/api/recipes/1/ingredients/salt");

    assert.equal(res.status, 204);
    assert.deepEqual(calls, ["removeLine 1/7"]);
  });

  test("DELETE a line for an unknown ingredient is a 404", async () => {
    const res = await call("DELETE", "/api/recipes/1/ingredients/unobtainium");

    assert.equal(res.status, 404);
    assert.deepEqual(calls, [], "it should not have tried to delete anything");
  });

  test("DELETE a recipe answers 204", async () => {
    assert.equal((await call("DELETE", "/api/recipes/1")).status, 204);
    assert.deepEqual(calls, ["remove 1"]);
  });
});

// ===========================================================================
describe("ingredients", () => {
  test("GET /api/ingredients carries a recipe count", async () => {
    const res = await call("GET", "/api/ingredients");

    assert.equal(res.body[0].recipeCount, 2);
    assert.equal(res.body[0]._count, undefined);
  });

  test("GET /api/ingredients/7/recipes flattens the lines", async () => {
    const res = await call("GET", "/api/ingredients/7/recipes");

    assert.deepEqual(res.body, [
      { id: 1, title: "Carbonara", servings: 4, quantity: 1, unit: "tsp" },
    ]);
  });
});

// ===========================================================================
describe("the plumbing", () => {
  test("GET /api/health answers", async () => {
    assert.deepEqual((await call("GET", "/api/health")).body, { ok: true });
  });

  test("an unknown route names the method and path", async () => {
    const res = await call("GET", "/api/nope");

    assert.equal(res.status, 404);
    assert.match(res.body.error, /GET \/api\/nope/);
  });

  test("malformed JSON is a 400, not a 500", async () => {
    const res = await fetch(`${base}/api/recipes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: "{not json",
    });

    assert.equal(res.status, 400);
  });
});
