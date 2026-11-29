/**
 * THE ROUTES for recipes: HTTP, and only HTTP.
 *
 * Read what is left in this file. Every handler does the same four things:
 * pull values out of the request, validate their shape, call the service, and
 * choose a status code. No Prisma, no scaling arithmetic, no grouping.
 *
 * The status codes are the one thing that belongs HERE and nowhere else. A
 * service that returned 404 would be a service that only works over HTTP.
 */
import { Router } from "express";
import { notFound, badRequest, HttpError } from "../errors.js";
import { validateRecipe, validateLine, parseId } from "../validate.js";
import { findDuplicateIngredient } from "../services/recipes.js";

/** A positive integer from the query string, or a 400 that names the field. */
function positiveInt(value, field) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1) throw badRequest(`${field} must be a positive integer`);
  return n;
}

export function recipeRoutes(recipes) {
  const router = Router();

  // GET /api/recipes?ingredient=flour&maxMinutes=30
  router.get("/", async (req, res) => {
    res.json(await recipes.list({
      ingredient: req.query.ingredient,
      maxMinutes: req.query.maxMinutes === undefined
        ? undefined
        : positiveInt(req.query.maxMinutes, "maxMinutes"),
    }));
  });

  // GET /api/recipes/:id?servings=6
  router.get("/:id", async (req, res) => {
    const wanted = req.query.servings === undefined
      ? undefined
      : positiveInt(req.query.servings, "servings");

    const recipe = await recipes.get(parseId(req.params.id), wanted);
    if (!recipe) throw notFound("recipe");

    res.json(recipe);
  });

  // POST /api/recipes
  router.post("/", async (req, res) => {
    const data = validateRecipe(req.body);
    const lines = (req.body?.ingredients ?? []).map(validateLine);

    const duplicate = findDuplicateIngredient(lines);
    if (duplicate) throw new HttpError(400, `${duplicate} is listed twice`);

    res.status(201).json(await recipes.create(data, lines));
  });

  // PUT /api/recipes/:id/ingredients/:name — add or change one line
  router.put("/:id/ingredients/:name", async (req, res) => {
    const line = validateLine({ ...req.body, ingredient: req.params.name });

    const updated = await recipes.setLine(parseId(req.params.id), line);
    if (!updated) throw notFound("recipe");

    res.json(updated);
  });

  // DELETE /api/recipes/:id/ingredients/:name
  router.delete("/:id/ingredients/:name", async (req, res) => {
    const removed = await recipes.removeLine(
      parseId(req.params.id), String(req.params.name).toLowerCase());
    if (!removed) throw notFound("ingredient");

    res.status(204).end();
  });

  router.patch("/:id", async (req, res) => {
    const patch = validateRecipe(req.body, { partial: true });
    res.json(await recipes.update(parseId(req.params.id), patch));
  });

  // DELETE /api/recipes/:id — cascades to the lines, leaves the ingredients
  router.delete("/:id", async (req, res) => {
    await recipes.remove(parseId(req.params.id));
    res.status(204).end();
  });

  // GET /api/recipes/:id/shopping-list?servings=8
  router.get("/:id/shopping-list", async (req, res) => {
    const wanted = req.query.servings === undefined
      ? undefined
      : positiveInt(req.query.servings, "servings");

    const list = await recipes.shoppingList(parseId(req.params.id), wanted);
    if (!list) throw notFound("recipe");

    res.json(list);
  });

  return router;
}
