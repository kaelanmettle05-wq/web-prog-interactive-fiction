/**
 * Fails loudly when the Prisma CLI and the Prisma Client are not the same
 * version.
 *
 * WHY THIS FILE EXISTS. In October 2026 the npm `latest` tag for the two
 * packages points at different releases:
 *
 *     prisma          latest -> 8.0.0-rc.22     (a release candidate)
 *     @prisma/client  latest -> 7.10.0          (the last stable)
 *
 * So `npm install prisma @prisma/client`, with no version given, installs a
 * mismatched pair and says nothing. The CLI then generates a client the
 * runtime does not expect, and you get errors that point at your own code.
 *
 * That is why package.json pins both to an exact version — no caret. Keep it
 * that way, and bump both together.
 *
 *     node scripts/check-versions.mjs
 */
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);

/**
 * Reading a dependency's version is less simple than it looks: a modern package
 * may not EXPORT its own package.json, and then `require("pkg/package.json")`
 * throws ERR_PACKAGE_PATH_NOT_EXPORTED even though the package is installed.
 * @prisma/adapter-better-sqlite3 is one of those. So: try the easy way, then
 * resolve the entry point and walk up to the manifest on disk.
 */
const read = (pkg) => {
  try {
    return require(`${pkg}/package.json`).version;
  } catch { /* not exported — fall through */ }

  try {
    let dir = dirname(require.resolve(pkg));
    for (let i = 0; i < 6; i++) {
      try {
        const m = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
        if (m.name === pkg) return m.version;
      } catch { /* keep walking up */ }
      dir = dirname(dir);
    }
  } catch { /* not installed at all */ }

  return null;
};

const cli = read("prisma");
const client = read("@prisma/client");
const adapter = read("@prisma/adapter-better-sqlite3");

const problems = [];

if (!cli) problems.push("the `prisma` CLI is not installed (it is a devDependency)");
if (!client) problems.push("`@prisma/client` is not installed");
if (!adapter) problems.push("`@prisma/adapter-better-sqlite3` is not installed — Prisma 7 needs a driver adapter");

for (const [name, v] of [["@prisma/client", client], ["@prisma/adapter-better-sqlite3", adapter]]) {
  if (cli && v && cli !== v) problems.push(`version mismatch: prisma ${cli} vs ${name} ${v}`);
}

if ([cli, client, adapter].some((v) => v?.includes("-"))) {
  problems.push(`a pre-release is installed (prisma ${cli}, client ${client}, adapter ${adapter})`);
}

if (problems.length) {
  console.error("\n  Prisma version problem:\n");
  for (const p of problems) console.error(`    - ${p}`);
  console.error(`
    Fix it by installing the exact versions from package.json:

        npm install --save-exact @prisma/client@7.10.0 @prisma/adapter-better-sqlite3@7.10.0
        npm install --save-exact --save-dev prisma@7.10.0

    Never 'npm install prisma' without a version while 8.x is a release
    candidate: the npm 'latest' tag points at the RC for the CLI but at the
    stable release for the client.
`);
  process.exit(1);
}

console.log(`  prisma ${cli} / client ${client} / adapter ${adapter} — matched`);
