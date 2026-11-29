/**
 * THE ROUTES for ingredients: HTTP, and only HTTP.
 */
import { Router } from "express";
import { parseId } from "../validate.js";

export function ingredientRoutes(ingredients) {
  const router = Router();

  // GET /api/ingredients — every ingredient, with how many recipes use it
  router.get("/", async (req, res) => {
    res.json(await ingredients.list());
  });

  // GET /api/ingredients/:id/recipes — which recipes need this, and how much
  router.get("/:id/recipes", async (req, res) => {
    res.json(await ingredients.usedIn(parseId(req.params.id)));
  });

  // DELETE /api/ingredients/:id
  //
  // No check here on purpose. onDelete: Restrict means the database refuses
  // while a recipe still uses it; Prisma raises P2003 and errors.js maps it to
  // a 400. Checking first would be a check-then-act race for no benefit.
  router.delete("/:id", async (req, res) => {
    await ingredients.remove(parseId(req.params.id));
    res.status(204).end();
  });

  return router;
}
