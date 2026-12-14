/**
 * Production smoke test (T-094/T-101). Talks to a running API over HTTP.
 * Usage: node scripts/smoke.mjs [baseUrl]   (default http://localhost:3001)
 * Exit 0 = all checks passed.
 */
const base = (process.argv[2] ?? "http://localhost:3001").replace(/\/$/, "");
let failures = 0;

async function check(name, fn) {
  try {
    await fn();
    console.log(`  ok   ${name}`);
  } catch (err) {
    failures += 1;
    console.log(`  FAIL ${name}: ${err.message}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

let cookie = "";
let email = "";

await check("GET /healthz", async () => {
  const res = await fetch(`${base}/healthz`);
  assert(res.ok, `status ${res.status}`);
  const body = await res.json();
  assert(body.ok === true, "ok flag");
});

await check("register + session cookie", async () => {
  email = `smoke-${Date.now()}@example.org`;
  const res = await fetch(`${base}/api/auth/register`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password: "smoke-password-1", name: "Smoke", tenantName: "Smoke Org" }),
  });
  assert(res.ok, `status ${res.status}`);
  cookie = (res.headers.get("set-cookie") ?? "").split(";")[0];
  assert(cookie.includes("patchline_session="), "session cookie present");
});

await check("GET /api/auth/me", async () => {
  const res = await fetch(`${base}/api/auth/me`, { headers: { cookie } });
  assert(res.ok && (await res.json()).user?.email === email, "identity matches");
});

let incidentId = "";
await check("create incident + search", async () => {
  const asset = await fetch(`${base}/api/assets`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ code: "SMK-1", name: "Smoke Pump", category: "WATER", locationName: "Smoke site", landmark: "Gate" }),
  });
  assert(asset.ok, `asset ${asset.status}`);
  const created = await fetch(`${base}/api/incidents`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ description: "No water at smoke pump", category: "WATER", locationText: "Smoke site" }),
  });
  assert(created.ok, `incident ${created.status}`);
  incidentId = (await created.json()).incidentId;
  assert(incidentId, "incidentId returned");
  const search = await fetch(`${base}/api/search?q=water`, { headers: { cookie } });
  assert(search.ok, `search ${search.status}`);
});

await check("evidence gate (verify without evidence -> 409)", async () => {
  const res = await fetch(`${base}/api/incidents/${incidentId}/verification`, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify({ outcome: "PASS", evidenceNotes: "looks fine" }),
  });
  assert(res.status === 409, `expected 409, got ${res.status}`);
});

await check("GET /api/integrations (truthful states)", async () => {
  const res = await fetch(`${base}/api/integrations`, { headers: { cookie } });
  assert(res.ok, `status ${res.status}`);
});

console.log(failures === 0 ? "SMOKE OK" : `SMOKE FAILED (${failures} check(s))`);
process.exit(failures === 0 ? 0 : 1);
