/**
 * THE DATA LAYER for recipes. Prisma lives here and nowhere else.
 *
 * Every function in this file does one thing: ask the database something, or
 * tell it something. There is no `req`, no `res`, no status code, and no
 * decision about what an answer means. That is deliberate — it is what lets a
 * test replace this whole file with an object literal.
 *
 * It is a FACTORY: it takes the client rather than importing it, so the caller
 * decides which database this talks to.
 */

/**
 * A recipe is two levels deep: recipe -> lines -> ingredient, because the line
 * in the middle carries the quantity. Every read that needs the ingredients
 * uses this, so the shape is the same everywhere.
 */
export const WITH_LINES = {
  ingredients: {
    include: { ingredient: true },
    orderBy: { ingredient: { name: "asc" } },
  },
};

export function createRecipeData(prisma) {
  return {
    /**
     * `where` is built by the caller. A relation FILTER is evaluated by the
     * database — Prisma cannot know which recipes match without asking it.
     * That is not true of `include`, which fetches each table separately and
     * stitches the rows together in the client.
     */
    listWithCounts(where = {}) {
      return prisma.recipe.findMany({
        where,
        orderBy: { title: "asc" },
        include: { _count: { select: { ingredients: true } } },
      });
    },

    findWithLines(id) {
      return prisma.recipe.findUnique({ where: { id }, include: WITH_LINES });
    },

    exists(id) {
      return prisma.recipe.findUnique({ where: { id }, select: { id: true } });
    },

    /**
     * One nested write creates the recipe, every line, and any ingredient that
     * did not exist yet. A nested write is ALREADY one transaction.
     */
    createWithLines(data, lines) {
      return prisma.recipe.create({
        data: {
          ...data,
          ingredients: {
            create: lines.map((line) => ({
              quantity: line.quantity,
              unit: line.unit,
              note: line.note,
              ingredient: {
                connectOrCreate: {              // reuse the row, or make it
                  where: { name: line.ingredient },
                  create: { name: line.ingredient },
                },
              },
            })),
          },
        },
        include: WITH_LINES,
      });
    },

    update(id, data) {
      return prisma.recipe.update({ where: { id }, data, include: WITH_LINES });
    },

    remove(id) {
      return prisma.recipe.delete({ where: { id } });
    },

    /**
     * TWO writes that must both happen or neither: find-or-create the
     * ingredient, then put the line on it. They cannot be nested, because the
     * second needs the id the first returns — so $transaction gives back the
     * guarantee a nested write would have had. If anything inside throws, the
     * whole thing is rolled back.
     */
    setLine(recipeId, line) {
      return prisma.$transaction(async (tx) => {
        const ingredient = await tx.ingredient.upsert({
          where: { name: line.ingredient },
          update: {},
          create: { name: line.ingredient },
        });

        await tx.recipeIngredient.upsert({
          where: { recipeId_ingredientId: { recipeId, ingredientId: ingredient.id } },
          update: { quantity: line.quantity, unit: line.unit, note: line.note },
          create: {
            recipeId, ingredientId: ingredient.id,
            quantity: line.quantity, unit: line.unit, note: line.note,
          },
        });

        return tx.recipe.findUnique({ where: { id: recipeId }, include: WITH_LINES });
      });
    },

    /** Throws P2025 when there is no such line — which errors.js maps to 404. */
    removeLine(recipeId, ingredientId) {
      return prisma.recipeIngredient.delete({
        where: { recipeId_ingredientId: { recipeId, ingredientId } },
      });
    },
  };
}
