import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

/** True when this module was executed directly (tsx/node script) rather than imported. */
export function isMain(moduleUrl: string): boolean {
  const entry = process.argv[1];
  if (!entry) return false;
  try {
    return realpathSync(entry) === realpathSync(fileURLToPath(moduleUrl));
  } catch {
    return false;
  }
}
