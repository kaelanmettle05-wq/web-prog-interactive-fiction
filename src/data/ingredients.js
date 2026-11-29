/**
 * THE DATA LAYER for ingredients. Prisma lives here and nowhere else.
 */
export function createIngredientData(prisma) {
  return {
    listWithCounts() {
      return prisma.ingredient.findMany({
        include: { _count: { select: { usedIn: true } } },
        orderBy: { name: "asc" },
      });
    },

    findByName(name) {
      return prisma.ingredient.findUnique({ where: { name } });
    },

    /** The lines that use this ingredient, each with the recipe it belongs to. */
    linesFor(ingredientId) {
      return prisma.recipeIngredient.findMany({
        where: { ingredientId },
        include: { recipe: { select: { id: true, title: true, servings: true } } },
        orderBy: { recipe: { title: "asc" } },
      });
    },

    /**
     * onDelete: Restrict means the DATABASE refuses while a recipe still uses
     * it. Prisma raises P2003, which errors.js maps to a 400 — and that is the
     * right answer: deleting flour must not silently empty every recipe.
     */
    remove(id) {
      return prisma.ingredient.delete({ where: { id } });
    },
  };
}
