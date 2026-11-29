// Tiny .env loader, so the project needs no dotenv dependency.
import { readFileSync, existsSync } from "node:fs";

const file = new URL("../.env", import.meta.url);
if (existsSync(file)) {
  for (const line of readFileSync(file, "utf8").split("\n")) {
    const m = line.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
    if (!m) continue;
    const [, key, raw = ""] = m;
    if (process.env[key] === undefined) {
      process.env[key] = raw.trim().replace(/^(['"])(.*)\1$/, "$2");
    }
  }
}
