/**
 * THE SERVICE LAYER for ingredients.
 *
 * Small, because ingredients have few rules of their own — which is itself
 * worth noticing. A service layer is not an obligation to invent logic; where
 * there is none, the service is a thin pass-through and that is correct. The
 * test is whether the layer has something to say SOMEWHERE, not everywhere.
 */

/** Pure: flatten the lines into "which recipes need this, and how much". */
export const asRecipeUsage = (lines) =>
  lines.map((l) => ({ ...l.recipe, quantity: l.quantity, unit: l.unit }));

export function createIngredientService(data) {
  return {
    async list() {
      const ingredients = await data.listWithCounts();
      return ingredients.map(({ _count, ...i }) => ({ ...i, recipeCount: _count.usedIn }));
    },

    /** null when there is no such ingredient — the route turns that into 404. */
    async usedIn(id) {
      return asRecipeUsage(await data.linesFor(id));
    },

    findByName(name) {
      return data.findByName(name);
    },

    remove(id) {
      return data.remove(id);
    },
  };
}
