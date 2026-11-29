/**
 * ONE PrismaClient for the whole process.
 *
 * PRISMA 7 CHANGED HOW THIS FILE LOOKS. The client no longer reads the schema
 * to find the database: you hand it a DRIVER ADAPTER — an ordinary npm package
 * that owns the connection. For a local SQLite file that is
 * @prisma/adapter-better-sqlite3.
 *
 * Two halves, and they must agree:
 *   prisma.config.mjs  tells the CLI where the database is (migrate, studio)
 *   this file          tells the running application where it is
 *
 * The dynamic import below is deliberate: `@prisma/client` is a stub that
 * re-exports whatever `prisma generate` wrote into node_modules/.prisma/client.
 * Before you have generated it there is nothing to re-export, and a static
 * named import fails at LINK time with
 *
 *     SyntaxError: The requested module '@prisma/client' does not provide an
 *     export named 'PrismaClient'
 *
 * which points at this line and says nothing about the real cause. A dynamic
 * import fails at runtime instead, so the message below can be useful.
 */
import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";

const url = process.env.DATABASE_URL ?? "file:./prisma/dev.db";

let PrismaClient;
try {
  ({ PrismaClient } = await import("@prisma/client"));
} catch (err) {
  console.error(`
  The Prisma client has not been generated yet.

      npm run setup        (migrate + seed, first time)
      npx prisma generate  (if the database already exists)

  Original error: ${err.message.split("\n")[0]}
`);
  process.exit(1);
}

const adapter = new PrismaBetterSqlite3({ url });

export const prisma = new PrismaClient({ adapter });

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
}
