/**
 * Applies audited E2E task statuses to the Markdown checklists.
 * Source of truth: status.json next to this script (id -> {box, note}).
 * box: "x" Done | "~" Partial | " " Deferred/Not started.
 * Also writes the same map to E2E-Platform-ToDo/status.json for the workbook sync.
 */
import { readFileSync, writeFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..");
const map = JSON.parse(readFileSync(join(here, "e2e-status.json"), "utf8"));
const dir = join(root, "E2E-Platform-ToDo", "checklists");

let applied = 0;
const missing = [];
for (const file of readdirSync(dir).filter((f) => f.endsWith(".md"))) {
  const path = join(dir, file);
  const lines = readFileSync(path, "utf8").split(/\r?\n/);
  let changed = false;
  for (let i = 0; i < lines.length; i += 1) {
    const m = lines[i].match(/^- \[.\] \*\*(T-\d{3})\b/);
    if (!m) continue;
    const entry = map[m[1]];
    if (!entry) { missing.push(m[1]); continue; }
    // Strip any previous status note so re-runs replace rather than append.
    const base = lines[i].replace(/^- \[.\]/, `- [${entry.box}]`).replace(/\s+—\s*(Done|Partial|Deferred|Not started)\b.*$/, "");
    lines[i] = `${base} — ${entry.note}`;
    changed = true;
    applied += 1;
  }
  if (changed) writeFileSync(path, lines.join("\n"), "utf8");
}

writeFileSync(join(root, "E2E-Platform-ToDo", "status.json"), JSON.stringify(map, null, 2), "utf8");
const counts = { x: 0, "~": 0, " ": 0 };
for (const v of Object.values(map)) counts[v.box] = (counts[v.box] ?? 0) + 1;
console.log(`applied=${applied} done=${counts.x} partial=${counts["~"]} deferred=${counts[" "]} missing=${missing.length}`);
if (missing.length) { console.error("missing:", missing.join(",")); process.exit(1); }
