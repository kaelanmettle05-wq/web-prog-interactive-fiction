/**
 * Builds the Express app from its SERVICES.
 *
 * Note what it does not take: a Prisma client. The app knows nothing about the
 * database — it is handed two objects with methods on them. In production
 * server.js builds those from the real client; in a test, tests/routes.test.js
 * builds them from an object literal and the routes never notice.
 *
 * That is the whole return on splitting the layers, and it is measurable: the
 * route tests run with no database, no migration and no fixtures.
 */
import express from "express";
import { recipeRoutes } from "./routes/recipes.js";
import { ingredientRoutes } from "./routes/ingredients.js";
import { errorHandler, notFoundHandler } from "./errors.js";

export function createApp({ recipes, ingredients }) {
  const app = express();
  app.use(express.json());

  app.get("/api/health", (req, res) => res.json({ ok: true }));
  app.use("/api/recipes", recipeRoutes(recipes));
  app.use("/api/ingredients", ingredientRoutes(ingredients));

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
