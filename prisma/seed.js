import "../src/env.js";

// Prisma 7 needs a driver adapter, and db.js already builds one. Importing the
// shared client here rather than calling `new PrismaClient()` is also the rule
// the rest of the project follows: ONE client per process, in one file.
import { prisma } from "../src/db.js";

// Where each ingredient lives in the shop — used by the shopping list.
const AISLES = {
  flour: "dry goods", sugar: "dry goods", salt: "dry goods", rice: "dry goods",
  butter: "dairy", milk: "dairy", eggs: "dairy", "parmesan": "dairy",
  onion: "produce", garlic: "produce", tomato: "produce", basil: "produce",
  "olive oil": "oils", "black pepper": "spices",
  spaghetti: "dry goods", pancetta: "meat",
};

const recipes = [
  {
    title: "Spaghetti alla carbonara",
    servings: 4,
    minutes: 25,
    method: "Fry the pancetta. Beat the eggs with the parmesan. Toss off the heat.",
    ingredients: [
      { ingredient: "spaghetti", quantity: 400, unit: "g" },
      { ingredient: "pancetta", quantity: 150, unit: "g", note: "cut into strips" },
      { ingredient: "eggs", quantity: 4, unit: "" },
      { ingredient: "parmesan", quantity: 80, unit: "g", note: "finely grated" },
      { ingredient: "black pepper", quantity: 1, unit: "tsp" },
    ],
  },
  {
    title: "Tomato sauce",
    servings: 6,
    minutes: 40,
    method: "Soften the onion and garlic. Add the tomatoes. Simmer.",
    ingredients: [
      { ingredient: "tomato", quantity: 800, unit: "g" },
      { ingredient: "onion", quantity: 1, unit: "" },
      { ingredient: "garlic", quantity: 2, unit: "", note: "cloves" },
      { ingredient: "olive oil", quantity: 2, unit: "tbsp" },
      { ingredient: "basil", quantity: 1, unit: "pinch" },
      { ingredient: "salt", quantity: 1, unit: "tsp" },
    ],
  },
  {
    title: "Shortcrust pastry",
    servings: 8,
    minutes: 15,
    method: "Rub the butter into the flour. Add water until it comes together. Rest it cold.",
    ingredients: [
      { ingredient: "flour", quantity: 250, unit: "g" },
      { ingredient: "butter", quantity: 125, unit: "g", note: "cold, diced" },
      { ingredient: "salt", quantity: 1, unit: "pinch" },
    ],
  },
];

// Start from scratch so re-seeding is safe. Deleting the recipes cascades to
// the lines; the ingredients are Restrict, so they have to go afterwards.
await prisma.recipe.deleteMany({});
await prisma.ingredient.deleteMany({});

for (const { ingredients, ...recipe } of recipes) {
  await prisma.recipe.create({
    data: {
      ...recipe,
      ingredients: {
        create: ingredients.map((line) => ({
          quantity: line.quantity,
          unit: line.unit,
          note: line.note ?? null,
          ingredient: {
            connectOrCreate: {
              where: { name: line.ingredient },
              create: { name: line.ingredient, aisle: AISLES[line.ingredient] ?? null },
            },
          },
        })),
      },
    },
  });
}

const [r, i, l] = await Promise.all([
  prisma.recipe.count(), prisma.ingredient.count(), prisma.recipeIngredient.count(),
]);

console.log(`seeded: ${r} recipes, ${i} ingredients, ${l} lines`);
console.log("note: salt appears in two recipes — one row, two lines");

await prisma.$disconnect();
