/**
 * The schema's rules, verified against a REAL database.
 *
 *     npm run sql
 *
 * Prisma's engines could not be downloaded where this was built, so the Prisma
 * calls themselves were not executed. What CAN be verified is the thing that
 * actually matters: that the schema means what the chapter says it means. This
 * runs the equivalent SQL against the SQLite built into Node.
 */
import { DatabaseSync } from "node:sqlite";

const db = new DatabaseSync(":memory:");
db.exec("PRAGMA foreign_keys = ON;");

db.exec(`
CREATE TABLE Recipe (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  servings INTEGER NOT NULL DEFAULT 4,
  minutes INTEGER,
  method TEXT,
  createdAt DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP);

CREATE TABLE Ingredient (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  aisle TEXT);

CREATE TABLE RecipeIngredient (
  recipeId INTEGER NOT NULL REFERENCES Recipe(id) ON DELETE CASCADE,
  ingredientId INTEGER NOT NULL REFERENCES Ingredient(id) ON DELETE RESTRICT,
  quantity REAL NOT NULL,
  unit TEXT NOT NULL,
  note TEXT,
  PRIMARY KEY (recipeId, ingredientId));
`);

db.exec(`INSERT INTO Recipe (title, servings) VALUES ('Carbonara', 4), ('Pastry', 8)`);
db.exec(`INSERT INTO Ingredient (name, aisle) VALUES ('salt','dry goods'), ('flour','dry goods'), ('eggs','dairy')`);
db.exec(`INSERT INTO RecipeIngredient (recipeId,ingredientId,quantity,unit) VALUES
  (1,1,1,'tsp'), (1,3,4,''), (2,2,250,'g'), (2,1,1,'pinch')`);

const n = (t, w = "") => db.prepare(`SELECT COUNT(*) c FROM ${t} ${w}`).get().c;
const ok = (pass, label, note = "") =>
  console.log(`  ${pass ? "✔" : "✖"} ${label}${note ? "  — " + note : ""}`);

console.log("\n1. one ingredient row, used by several recipes");
const saltUses = n("RecipeIngredient", "WHERE ingredientId = 1");
ok(n("Ingredient", "WHERE name='salt'") === 1 && saltUses === 2,
   `salt is 1 row, referenced by ${saltUses} lines`, "that is the point of a join table");

console.log("\n2. the composite primary key: one line per pair");
let refused = false;
try { db.exec(`INSERT INTO RecipeIngredient (recipeId,ingredientId,quantity,unit) VALUES (1,1,2,'tsp')`); }
catch { refused = true; }
ok(refused, "listing the same ingredient twice in one recipe is refused",
   "Prisma raises P2002 → HTTP 409");

console.log("\n3. the payload really lives on the link");
const rows = db.prepare(`SELECT r.title, i.name, ri.quantity, ri.unit
  FROM RecipeIngredient ri
  JOIN Recipe r ON r.id = ri.recipeId
  JOIN Ingredient i ON i.id = ri.ingredientId
  WHERE i.name = 'salt' ORDER BY r.title`).all();
console.log("    ", rows.map((r) => `${r.title}: ${r.quantity}${r.unit} of ${r.name}`));
ok(rows.length === 2 && rows[0].unit !== rows[1].unit,
   "the same ingredient, two different quantities and units",
   "neither Recipe nor Ingredient could hold this");

console.log("\n4. onDelete: Cascade on the recipe side");
const before = n("RecipeIngredient");
db.exec(`DELETE FROM Recipe WHERE id = 1`);
ok(n("RecipeIngredient") === before - 2,
   `lines ${before} → ${n("RecipeIngredient")}`, "the recipe took its lines with it");

console.log("\n5. onDelete: Restrict on the ingredient side");
refused = false;
try { db.exec(`DELETE FROM Ingredient WHERE name = 'flour'`); } catch { refused = true; }
ok(refused, "deleting an ingredient still used by a recipe is refused",
   "P2003 → HTTP 400, instead of silently emptying a recipe");

refused = false;
try { db.exec(`DELETE FROM Ingredient WHERE name = 'eggs'`); } catch { refused = true; }
ok(!refused, "an ingredient nothing uses CAN be deleted", "Restrict blocks, it does not forbid");

console.log("\n6. scaling is arithmetic at read time, not a stored column");
const pastry = db.prepare(`SELECT quantity, unit FROM RecipeIngredient
  WHERE recipeId = 2 AND ingredientId = 2`).get();
const factor = 12 / 8;
console.log(`     stored for 8 servings : ${pastry.quantity}${pastry.unit}`);
console.log(`     asked for 12 servings : ${pastry.quantity * factor}${pastry.unit}`);
ok(pastry.quantity === 250 && pastry.quantity * factor === 375,
   "the row never changed", "a stored 'scaled' column would be a second source of truth");

console.log("\n7. the PUT route's two writes are one transaction");
// find-or-create the ingredient, then put the line on it. The route wraps both
// in prisma.$transaction, and this is the rule that buys: a failure between
// them must leave NOTHING behind — no ingredient created by a failed request.
const ingredientsBefore = n("Ingredient");

let rolledBack = false;
try {
  db.exec("BEGIN");
  db.exec(`INSERT INTO Ingredient (name) VALUES ('saffron')`);        // write 1
  db.exec(`INSERT INTO RecipeIngredient (recipeId, ingredientId, quantity, unit)
           VALUES (99, (SELECT id FROM Ingredient WHERE name='saffron'), 1, 'g')`);
  db.exec("COMMIT");                                  // write 2 points at recipe 99
} catch {
  db.exec("ROLLBACK");
  rolledBack = true;
}

ok(rolledBack, "the second write failed — recipe 99 does not exist",
   "FOREIGN KEY refused it, exactly as it would through Prisma");
ok(n("Ingredient") === ingredientsBefore,
   `ingredients ${ingredientsBefore} → ${n("Ingredient")}, not ${ingredientsBefore + 1}`,
   "without the transaction, 'saffron' would survive a request that returned an error");
