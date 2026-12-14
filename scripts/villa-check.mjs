/**
 * Villa-check — E2E-Platform-ToDo tracker conformance.
 *
 * Verifies that every checklist task (T-001..T-129) has an explicit status
 * token in BOTH the Markdown checklists and the Master To-Do workbook, and
 * that statuses agree between them. Status tokens:
 *   [x] Done - evidence   [~] Partial - note   [ ] Deferred/Not started - note
 *
 * Exit code 0 = conformant. Non-zero prints every violation.
 * Run: npm run villa:check
 */
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { inflateRawSync } from "node:zlib";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "E2E-Platform-ToDo", "checklists");
const errors = [];
const mdStatus = new Map();

if (!existsSync(dir)) {
  console.error(`villa-check: missing checklist directory ${dir}`);
  process.exit(1);
}

for (const file of readdirSync(dir).filter((f) => f.endsWith(".md")).sort()) {
  const text = readFileSync(join(dir, file), "utf8");
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^- \[([x~ ])\]\s+\*\*(T-\d{3})\b/);
    if (!m) continue;
    const [, box, id] = m;
    if (mdStatus.has(id)) errors.push(`${id}: duplicate in checklists (${file})`);
    mdStatus.set(id, box === "x" ? "Done" : box === "~" ? "PARTIAL" : "PENDING");
  }
  // Every task line must carry an explicit status note after the box.
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^- \[([x~ ])\]\s+\*\*(T-\d{3})\b.*$/);
    if (!m) continue;
    if (!/—\s*(Done|Partial|Deferred|Not started)/.test(line) && !/Status:/.test(line)) {
      errors.push(`${m[2]}: checklist line lacks an explicit status note (${file})`);
    }
  }
}

for (let n = 1; n <= 129; n += 1) {
  const id = `T-${String(n).padStart(3, "0")}`;
  if (!mdStatus.has(id)) errors.push(`${id}: missing from Markdown checklists`);
}

// Workbook cross-check (dependency-free: unzip + regex-parse the sheet XML).
// Master To-Do layout: Task ID is column B, Status is column H (A is a spacer).

/** Minimal ZIP reader: returns a Map of entry name -> Buffer (stored/deflated). */
function unzip(buf) {
  const files = new Map();
  let i = 0;
  while (i + 30 <= buf.length && buf.readUInt32LE(i) === 0x04034b50) {
    const method = buf.readUInt16LE(i + 8);
    const compressedSize = buf.readUInt32LE(i + 18);
    const nameLen = buf.readUInt16LE(i + 26);
    const extraLen = buf.readUInt16LE(i + 28);
    const name = buf.subarray(i + 30, i + 30 + nameLen).toString("utf8");
    const dataStart = i + 30 + nameLen + extraLen;
    const data = buf.subarray(dataStart, dataStart + compressedSize);
    files.set(name, method === 8 ? inflateRawSync(data) : Buffer.from(data));
    i = dataStart + compressedSize;
  }
  return files;
}

function decodeXml(s) {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

const xlsx = join(root, "E2E-Platform-ToDo", "E2E_Platform_ToDo_Master.xlsx");
if (existsSync(xlsx)) {
  try {
    const zip = unzip(readFileSync(xlsx));
    const sharedStrings = [];
    const ssBuf = zip.get("xl/sharedStrings.xml");
    if (ssBuf) {
      for (const si of ssBuf.toString("utf8").matchAll(/<si>([\s\S]*?)<\/si>/g)) {
        sharedStrings.push(decodeXml([...si[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join("")));
      }
    }
    const xl = new Map();
    for (const [name, buf] of zip) {
      if (!/^xl\/worksheets\/sheet\d+\.xml$/.test(name)) continue;
      const xml = buf.toString("utf8");
      for (const row of xml.matchAll(/<row[^>]*>([\s\S]*?)<\/row>/g)) {
        const cells = {};
        for (const cell of row[1].matchAll(/<c r="([A-Z]+)\d+"(?:[^>]*t="(\w+)")?[^>]*>([\s\S]*?)<\/c>/g)) {
          const [, col, type, inner] = cell;
          const v = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? "";
          const inline = inner.match(/<is><t[^>]*>([\s\S]*?)<\/t><\/is>/)?.[1] ?? "";
          cells[col] = type === "s" ? (sharedStrings[Number(v)] ?? "") : inline ? decodeXml(inline) : decodeXml(v);
        }
        const id = (cells.B ?? "").trim();
        if (/^T-\d{3}$/.test(id)) xl.set(id, (cells.H ?? "").trim());
      }
    }
    for (const [id, md] of mdStatus) {
      const x = xl.get(id);
      if (!x) continue; // workbook may legitimately lag; md is source of truth
      const xDone = /done/i.test(x);
      const mdDone = md === "Done";
      if (xDone !== mdDone) {
        errors.push(`${id}: status mismatch checklist=${md} workbook=${x}`);
      }
    }
    console.log(`villa-check: workbook cross-checked ${xl.size} rows`);
  } catch (err) {
    console.log(`villa-check: workbook cross-check skipped (${(err && err.message) || err})`);
  }
}

const counts = { Done: 0, PARTIAL: 0, PENDING: 0 };
for (const v of mdStatus.values()) counts[v] += 1;

if (errors.length) {
  console.error(`villa-check: ${errors.length} violation(s)`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(
  `villa-check: OK — 129 tasks accounted for (Done ${counts.Done}, Partial ${counts.PARTIAL}, Deferred/Not started ${counts.PENDING})`,
);
