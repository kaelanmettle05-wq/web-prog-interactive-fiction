/**
 * Prisma 7 configuration.
 *
 * WHY THIS FILE EXISTS. Up to Prisma 6 the connection string lived in the
 * schema:
 *
 *     datasource db {
 *       provider = "sqlite"
 *       url      = env("DATABASE_URL")     // <- removed in Prisma 7
 *     }
 *
 * Prisma 7 refuses that schema outright:
 *
 *     Error code: P1012
 *     error: The datasource property `url` is no longer supported in schema
 *     files. Move connection URLs for Migrate to `prisma.config.ts` ...
 *
 * So the address moved here, where the CLI reads it, and to the driver adapter
 * in src/db.js, where the running application reads it. The schema is now only
 * about the shape of the data.
 *
 * Note the extension: .mjs. Prisma accepts prisma.config in ts, mts, cts, js,
 * mjs or cjs — TypeScript is NOT required, which is why this project stays
 * plain JavaScript.
 */
import { defineConfig } from "prisma/config";

// A literal default so a fresh clone works with no .env at all. Override it
// for a different file — the test suite points DATABASE_URL at its own.
const url = process.env.DATABASE_URL ?? "file:./prisma/dev.db";

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: { url },
});
