/**
 * Production preflight (T-073/T-110 evidence checklist). Checks the things a
 * go-live review needs, prints pass/warn/fail per item, exits non-zero on fail.
 * Usage: node scripts/preflight.mjs [--base-url http://localhost:3001]
 */
import { existsSync } from "node:fs";

const baseFlag = process.argv.indexOf("--base-url");
const base = (baseFlag > -1 ? process.argv[baseFlag + 1] : "http://localhost:3001").replace(/\/$/, "");
let failures = 0;
let warnings = 0;

function pass(name, detail = "") { console.log(`  PASS ${name}${detail ? ` — ${detail}` : ""}`); }
function warn(name, detail = "") { warnings += 1; console.log(`  WARN ${name}${detail ? ` — ${detail}` : ""}`); }
function fail(name, detail = "") { failures += 1; console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ""}`); }

console.log(`PATCHLINE preflight against ${base}`);

// --- env / config ---
const required = ["DATABASE_URL"];
for (const name of required) {
  if (process.env[name]) pass(`env ${name} set`);
  else fail(`env ${name} set`, "not set (PGlite is dev-only)");
}
if (process.env.NODE_ENV === "production") pass("NODE_ENV=production");
else warn("NODE_ENV=production", `currently "${process.env.NODE_ENV ?? "unset"}"`);
if (process.env.DEMO_MODE === "false") pass("DEMO_MODE=false");
else warn("DEMO_MODE=false", "demo endpoints still enabled");
for (const name of ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_PHONE_NUMBER"]) {
  if (process.env[name]) pass(`env ${name} set`);
  else warn(`env ${name} set`, "Twilio integrations will be DISABLED");
}

// --- repo artefacts ---
for (const p of ["docs/api/openapi.yaml", "docs/operations/runbook.md", "CHANGELOG.md", "infrastructure/docker/Dockerfile.api"]) {
  if (existsSync(p)) pass(`artefact ${p}`);
  else fail(`artefact ${p}`, "missing");
}

// --- live probe ---
try {
  const res = await fetch(`${base}/healthz`, { signal: AbortSignal.timeout(5000) });
  if (res.ok) {
    const body = await res.json();
    pass("GET /healthz", `mode=${body.mode}`);
  } else {
    fail("GET /healthz", `status ${res.status}`);
  }
} catch (err) {
  fail("GET /healthz", `${err.message} (is the API running?)`);
}

console.log(`preflight: ${failures} failure(s), ${warnings} warning(s)`);
process.exit(failures > 0 ? 1 : 0);
