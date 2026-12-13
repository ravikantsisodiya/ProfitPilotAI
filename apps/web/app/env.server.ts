import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Loads the nearest workspace .env without overwriting variables supplied by Shopify CLI. */
export function loadWorkspaceEnv(): void {
  if (typeof process.loadEnvFile !== "function") return;
  const starts = [process.cwd(), dirname(fileURLToPath(import.meta.url))];
  for (const start of starts) {
    let dir = start;
    for (let depth = 0; depth < 6; depth += 1) {
      const candidate = resolve(dir, ".env");
      if (existsSync(candidate)) {
        process.loadEnvFile(candidate);
        return;
      }
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
}
