/**
 * The composition root: the one file that knows how the layers fit together.
 *
 *     Prisma client  ->  data  ->  service  ->  routes  ->  app
 *
 * Every arrow is an argument, not an import. That is what makes each layer
 * replaceable: the tests build the same app from a fake data layer, and
 * nothing below them changes.
 */
import "./env.js";
import { prisma } from "./db.js";

import { createRecipeData } from "./data/recipes.js";
import { createIngredientData } from "./data/ingredients.js";
import { createRecipeService } from "./services/recipes.js";
import { createIngredientService } from "./services/ingredients.js";
import { createApp } from "./app.js";

const recipeData = createRecipeData(prisma);
const ingredientData = createIngredientData(prisma);

const app = createApp({
  recipes: createRecipeService(recipeData, ingredientData),
  ingredients: createIngredientService(ingredientData),
});

const port = Number(process.env.PORT ?? 3000);
app.listen(port, () => console.log(`listening on http://localhost:${port}`));
