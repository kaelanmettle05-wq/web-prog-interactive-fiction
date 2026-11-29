import { badRequest } from "./errors.js";

const isText = (v) => typeof v === "string" && v.trim() !== "";

function check(rules) {
  const problems = rules.filter((r) => r.failed).map((r) => r.message);
  if (problems.length) throw badRequest("invalid request body", problems);
}

export const UNITS = ["g", "kg", "ml", "l", "tbsp", "tsp", "pinch", ""];

export function validateRecipe(body, { partial = false } = {}) {
  const b = body ?? {};
  const has = (k) => k in b;

  check([
    { failed: (!partial || has("title")) && !isText(b.title), message: "title is required" },
    { failed: has("servings") && (!Number.isInteger(b.servings) || b.servings < 1),
      message: "servings must be a positive integer" },
    { failed: has("minutes") && b.minutes != null && (!Number.isInteger(b.minutes) || b.minutes < 1),
      message: "minutes must be a positive integer" },
  ]);

  const data = {};
  if (has("title")) data.title = b.title.trim();
  if (has("servings")) data.servings = b.servings;
  if (has("minutes")) data.minutes = b.minutes ?? null;
  if (has("method")) data.method = b.method?.trim() || null;
  return data;
}

/** One line of a recipe: the payload on the join. */
export function validateLine(body) {
  const b = body ?? {};

  check([
    { failed: !isText(b.ingredient), message: "ingredient is required" },
    { failed: typeof b.quantity !== "number" || !Number.isFinite(b.quantity) || b.quantity <= 0,
      message: "quantity must be a number greater than zero" },
    { failed: !UNITS.includes(b.unit ?? ""), message: `unit must be one of: ${UNITS.filter(Boolean).join(", ")} (or omitted)` },
  ]);

  return {
    // Ingredient names are normalised hard, or you end up with "Flour",
    // "flour " and "flour" as three different rows that never match.
    ingredient: b.ingredient.trim().toLowerCase(),
    quantity: b.quantity,
    unit: b.unit ?? "",
    note: b.note?.trim() || null,
  };
}

export function parseId(raw, what = "id") {
  const id = Number(raw);
  if (!Number.isInteger(id) || id < 1) throw badRequest(`${what} must be a positive integer`);
  return id;
}
