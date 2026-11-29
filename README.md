# recipe-box — Prisma example

A recipe box API. Two models and a join table — but the join table **carries
data of its own**, which is the whole point of this example.

> **Prisma 7 moved the connection string out of the schema.** If you have seen
> this error, you are looking at a project written for Prisma 6 or earlier:
>
> ```
> Error code: P1012
> error: The datasource property `url` is no longer supported in schema files.
> ```
>
> There are now three places instead of one, and they must agree:
>
> | | holds | used by |
> |---|---|---|
> | `prisma/schema.prisma` | `provider = "sqlite"` and **no url** | the shape of your data |
> | `prisma.config.mjs` | `datasource: { url }` | the CLI — `migrate`, `studio` |
> | `src/db.js` | a **driver adapter** built from the same url | the running application |
>
> The adapter is an ordinary npm package that owns the database connection:
> `@prisma/adapter-better-sqlite3` for a local SQLite file. Install it at the
> same version as the client, and pass it to the constructor:
> `new PrismaClient({ adapter })`.
>
> Note the config file extension: `.mjs`. Prisma accepts `prisma.config` as
> `ts`, `mts`, `cts`, `js`, `mjs` or `cjs` — **TypeScript is not required**.

## The idea in one picture

A recipe has many ingredients; an ingredient is in many recipes. That is a
many-to-many. But the link has to say *how much*: 200 g of flour, 4 eggs, a
pinch of salt. That quantity belongs to neither side — it belongs to the
**pair**.

```
   Recipe  1 ──── n  RecipeIngredient  n ──── 1  Ingredient
                          │
                          ├── quantity   200
                          ├── unit       "g"
                          └── note       "cold, diced"

   @@id([recipeId, ingredientId])     the pair IS the identity
```

Prisma can build a join table for you, implicitly: write `ingredients
Ingredient[]` on one side and `recipes Recipe[]` on the other and it does the
rest. But that table is Prisma's, and **you cannot add a column to it**. The
moment the relation carries a field, you declare the join model yourself.

This is the shape you meet most often in real applications: an order line with
a quantity, an enrolment with a grade, a membership with a role.

| | Use it when | Cost |
|---|---|---|
| **Implicit** `Tag[]` / `Post[]` | the link carries nothing | less to write; a migration the day it needs a field |
| **Explicit** join model | the link carries anything at all | one more model, and two levels of nesting in every query |

## Running it

```bash
npm install
cp .env.example .env          # Windows: copy .env.example .env
npm run setup                 # migration + seed — REQUIRED before the first start
npm start                     # http://localhost:3000
```

```bash
npm test        # 8 unit tests on the validation, no database
npm run sql     # the schema's rules, against real SQLite
npm run studio
```

```bash
curl http://localhost:3000/api/recipes
curl "http://localhost:3000/api/recipes/1?servings=6"        # scaled
curl "http://localhost:3000/api/recipes?ingredient=salt"     # filter two levels deep
curl "http://localhost:3000/api/recipes/1/shopping-list?servings=10"
curl http://localhost:3000/api/ingredients
```

## The API

| | | |
|---|---|---|
| `GET` | `/api/recipes` | `?ingredient=` `?maxMinutes=` |
| `POST` | `/api/recipes` | one nested write: recipe + lines + any new ingredient |
| `GET` | `/api/recipes/:id` | `?servings=` — scaled at read time |
| `PATCH` `DELETE` | `/api/recipes/:id` | |
| `PUT` | `/api/recipes/:id/ingredients/:name` | add or change one line |
| `DELETE` | `/api/recipes/:id/ingredients/:name` | remove one line |
| `GET` | `/api/recipes/:id/shopping-list` | `?servings=`, grouped by aisle |
| `GET` | `/api/ingredients` | with a recipe count each |
| `GET` | `/api/ingredients/:id/recipes` | which recipes need it, and how much |
| `DELETE` | `/api/ingredients/:id` | 400 while a recipe still uses it |

## How the code is laid out

Four layers, and each arrow below is an **argument**, not an import — which is
what makes every layer replaceable:

```
   src/server.js          the composition root — the only file that wires it up
        │
        ▼
   db.js ──▶ data/ ──▶ services/ ──▶ routes/ ──▶ app.js
   Prisma    queries    the rules     HTTP        Express
```

| Layer | Holds | Never contains |
|---|---|---|
| `data/` | every Prisma call, and nothing else | `req`, `res`, status codes, arithmetic |
| `services/` | scaling, grouping, the duplicate rule, the transaction | Prisma, `req`, `res`, status codes |
| `routes/` | parse, validate, call, choose the status code | Prisma, arithmetic |
| `errors.js` | P2002 / P2003 / P2025 and the body-parser failures → HTTP | — |

Those boundaries are checked, not just claimed:

```
appels Prisma hors de data/ : 0
req/res dans services/      : 0
status HTTP dans services/  : 0
```

### Why bother — the measurable part

Most of `services/recipes.js` is **pure functions**: `scaleRecipe`,
`buildShoppingList`, `findDuplicateIngredient`, `recipeFilter`. They take a
plain object and return one.

- `tests/services.test.js` — **18 tests**, no server, no database, no fixtures.
  Before the split, asserting that 12 portions of a recipe stored for 8 turns
  250 g of flour into 375 g meant starting Express and migrating SQLite.
- `tests/routes.test.js` — **19 tests** over real HTTP against a **fake data
  layer**: forty lines of object literal stand in for Prisma, the migration and
  the seed. The routes never notice.

The second file is the one to show in class. It could not have been written
before the split, because the routes spoke Prisma — and on a machine that
cannot reach Prisma's engine download, it would not have run at all.

> **It found a real bug the first time it ran.** `express.json()` throws before
> any route runs when the body is malformed, and `errors.js` only knew about
> `HttpError` and Prisma codes — so a client mistake came back as **500**
> instead of 400. Two branches in the error handler fixed it. The code looked
> right, it had been read, and it was wrong.

### What a service layer is not

For `DELETE /api/recipes/:id` the service is one line that forwards the call.
That is **not** a smell — regularity is worth something. But it is the test:
if *most* of them were pass-throughs, the layer would not be earning its keep.
Here five of the eight recipe routes have real service content, so it does.

Do not copy the shape into a project that has no rules to put in the middle.
Three folders with nothing in two of them is worse than two honest ones.

## The Prisma worth stealing

**A composite primary key.** `@@id([recipeId, ingredientId])` — no surrogate
`id`, because the pair already identifies the row. It also makes "this recipe
lists this ingredient twice" impossible at the database level.

**`upsert` on that composite key**, which is where the explicit join earns its
keep:

```js
await prisma.recipeIngredient.upsert({
  where: { recipeId_ingredientId: { recipeId, ingredientId } },
  update: { quantity, unit, note },
  create: { recipeId, ingredientId, quantity, unit, note },
});
```

Note the generated name: Prisma composes it from the two fields.

**A nested write that creates three things at once.** `POST /api/recipes`
creates the recipe, every line, and any ingredient that did not exist yet, in
one call:

```js
ingredients: {
  create: lines.map((line) => ({
    quantity: line.quantity,
    unit: line.unit,
    ingredient: {
      connectOrCreate: {
        where:  { name: line.ingredient },
        create: { name: line.ingredient },
      },
    },
  })),
}
```

**A `$transaction` where a nested write cannot reach.**
`PUT /api/recipes/:id/ingredients/:name` has to find-or-create the ingredient
*before* it can write the line, because the line needs the id the first call
returns. Two dependent writes cannot be nested, so they are wrapped instead:

```js
const updated = await prisma.$transaction(async (tx) => {
  const ingredient = await tx.ingredient.upsert({ … });
  await tx.recipeIngredient.upsert({ … });
  return tx.recipe.findUnique({ … });
});
```

A nested write is already one transaction — that is why `POST` needs none of
this. Here, without it, a failure between the two writes leaves an ingredient
that nothing uses, created by a request that returned an error. `npm run sql`
proves that rollback against real SQLite.

**Filtering two levels away.** "Recipes containing salt" reaches through the
link and lands on the ingredient:

```js
where: { ingredients: { some: { ingredient: { name: "salt" } } } }
```

A relation **filter** is evaluated by the database — Prisma cannot know which
recipes match without asking. That is *not* true of `include`, which fetches
each table separately and stitches the rows together in the client. Filtering
goes down; assembling comes back up.

**Two different `onDelete` rules, on purpose.**

| | | Because |
|---|---|---|
| `Recipe` → lines | `Cascade` | a line without its recipe is meaningless |
| `Ingredient` → lines | `Restrict` | deleting "flour" must not silently empty every recipe using it |

Neither is a default. Both are decisions you should be able to defend.

**Scaling is read-time arithmetic.** `?servings=12` multiplies on the way out;
nothing is stored. A `scaledQuantity` column would be a second source of truth,
and second sources of truth drift.

## What was and was not executed

Prisma's engine binaries could not be downloaded where this was built, so **the
Prisma calls themselves were not run**. Verified by running:

- **8 unit tests** on the validation, including the normalisation that stops
  "Flour", "flour " and "flour" becoming three rows;
- **the schema's six rules against real SQLite** (`npm run sql`): one
  ingredient row shared by several recipes, the composite key refusing a
  duplicate line, the payload genuinely living on the link, `Cascade` on one
  side, `Restrict` on the other, and scaling leaving the row untouched.

```
✔ salt is 1 row, referenced by 2 lines
✔ listing the same ingredient twice in one recipe is refused
✔ [ 'Carbonara: 1tsp of salt', 'Pastry: 1pinch of salt' ]
✔ lines 4 → 2 — the recipe took its lines with it
✔ deleting an ingredient still used by a recipe is refused
✔ an ingredient nothing uses CAN be deleted
```

`npm run setup` on your machine is the first moment Prisma itself runs.

## Versions

`prisma` and `@prisma/client` are both pinned to **7.10.0** with
`--save-exact`, and `scripts/check-versions.mjs` runs on `postinstall` to
enforce it. At the time of writing, npm's `latest` tag points at an 8.x release
candidate for the CLI but at stable 7.10.0 for the client, so an unpinned
install produces a mismatched pair silently. Check with `npm view prisma
dist-tags` before changing it.

beginning
