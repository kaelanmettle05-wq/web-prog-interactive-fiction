/**
 * THE SERVICE LAYER for recipes: the rules of the domain.
 *
 * Nothing in this file knows about HTTP — there is no `req`, no `res` and no
 * status code — and nothing in it knows about Prisma. It sits between the two
 * and holds the part that is neither: how a recipe scales, what a shopping
 * list is, and what counts as a bad basket of ingredients.
 *
 * Most of it is PURE FUNCTIONS, exported directly. That is the point: testing
 * the scaling rule needs no server, no database and no fixtures — just a plain
 * object and an assertion, in microseconds.
 *
 * The functions that must reach the database take the data layer as an
 * argument, so a test can hand them a fake one.
 */

// ---------------------------------------------------------------- pure rules

/**
 * Scaling is a READ-TIME calculation. The database stores the recipe once, for
 * its own serving count; asking for six portions never changes a row. A stored
 * "scaled" column would be a second source of truth.
 */
export const scaleFactor = (storedServings, wantedServings) =>
  wantedServings / storedServings;

/**
 * Flattens the join rows into something a client can use, scaling as it goes.
 *
 * Coming out of Prisma a recipe has `ingredients`, each of which is a
 * RecipeIngredient (the line), each of which has an `ingredient`. Two levels,
 * because the middle one carries the quantity. That nesting is the price of
 * the payload, and the API should not make callers walk it.
 */
export function scaleRecipe(recipe, wantedServings = recipe.servings) {
  const factor = scaleFactor(recipe.servings, wantedServings);

  return {
    id: recipe.id,
    title: recipe.title,
    servings: Math.round(recipe.servings * factor),
    minutes: recipe.minutes,
    method: recipe.method,
    ingredients: recipe.ingredients?.map((line) => ({
      name: line.ingredient.name,
      aisle: line.ingredient.aisle,
      quantity: Number((line.quantity * factor).toFixed(2)),
      unit: line.unit,
      note: line.note,
    })),
  };
}

/**
 * The same lines, scaled and grouped by where they live in the shop.
 */
export function buildShoppingList(recipe, wantedServings = recipe.servings) {
  const factor = scaleFactor(recipe.servings, wantedServings);

  const aisles = {};
  for (const line of recipe.ingredients) {
    const aisle = line.ingredient.aisle ?? "other";
    (aisles[aisle] ??= []).push({
      name: line.ingredient.name,
      quantity: Number((line.quantity * factor).toFixed(2)),
      unit: line.unit,
    });
  }

  return { recipe: recipe.title, servings: wantedServings, aisles };
}

/**
 * Returns the name listed twice, or null.
 *
 * Note what it does NOT do: throw a 400. A service answers the question; the
 * route decides what the answer means over HTTP. That is the whole boundary.
 *
 * The composite primary key would refuse the duplicate anyway, with P2002 —
 * this exists so the message names the problem instead of saying "conflict".
 */
export function findDuplicateIngredient(lines) {
  const seen = new Set();
  for (const { ingredient } of lines) {
    if (seen.has(ingredient)) return ingredient;
    seen.add(ingredient);
  }
  return null;
}

/** The query shape for "recipes containing X, under N minutes". */
export function recipeFilter({ ingredient, maxMinutes } = {}) {
  const where = {};
  if (ingredient) {
    where.ingredients = { some: { ingredient: { name: String(ingredient).toLowerCase() } } };
  }
  if (maxMinutes !== undefined) where.minutes = { lte: maxMinutes };
  return where;
}

// --------------------------------------------------- rules that need the data

export function createRecipeService(data, ingredients) {
  return {
    async list(filter) {
      const recipes = await data.listWithCounts(recipeFilter(filter));
      return recipes.map(({ _count, ...r }) => ({ ...r, ingredientCount: _count.ingredients }));
    },

    /** null when there is no such recipe — the route turns that into a 404. */
    async get(id, wantedServings) {
      const recipe = await data.findWithLines(id);
      return recipe ? scaleRecipe(recipe, wantedServings ?? recipe.servings) : null;
    },

    async shoppingList(id, wantedServings) {
      const recipe = await data.findWithLines(id);
      return recipe ? buildShoppingList(recipe, wantedServings ?? recipe.servings) : null;
    },

    async create(recipeData, lines) {
      const created = await data.createWithLines(recipeData, lines);
      return scaleRecipe(created);
    },

    async update(id, patch) {
      return scaleRecipe(await data.update(id, patch));
    },

    remove(id) {
      return data.remove(id);
    },

    /** null when there is no such recipe. */
    async setLine(recipeId, line) {
      if (!(await data.exists(recipeId))) return null;
      return scaleRecipe(await data.setLine(recipeId, line));
    },

    /**
     * false when the ingredient is unknown. A line that exists for an
     * ingredient that does exist is deleted by the data layer, which lets
     * P2025 through when there is no such line — errors.js turns that into a
     * 404 as well, so both misses answer the same way.
     */
    async removeLine(recipeId, ingredientName) {
      const ingredient = await ingredients.findByName(ingredientName);
      if (!ingredient) return false;

      await data.removeLine(recipeId, ingredient.id);
      return true;
    },
  };
}
