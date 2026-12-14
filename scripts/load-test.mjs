/**
 * Lightweight local load test (T-077 substitute until k6 is available).
 * Hammers /healthz and an authenticated hot read, reporting p50/p95/p99.
 * Usage: node scripts/load-test.mjs [baseUrl] [concurrency] [requestsPerWorker]
 * This measures the local single-host shape — it is NOT a production SLO proof.
 */
const base = (process.argv[2] ?? "http://localhost:3001").replace(/\/$/, "");
const concurrency = Number(process.argv[3] ?? 10);
const perWorker = Number(process.argv[4] ?? 50);

async function timed(fn) {
  const t0 = performance.now();
  const res = await fn();
  return { ms: performance.now() - t0, status: res.status };
}

function stats(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const pick = (p) => sorted[Math.min(sorted.length - 1, Math.floor(p * sorted.length))] ?? 0;
  return {
    n: sorted.length,
    p50: pick(0.5).toFixed(1),
    p95: pick(0.95).toFixed(1),
    p99: pick(0.99).toFixed(1),
    max: (sorted[sorted.length - 1] ?? 0).toFixed(1),
  };
}

// Register a load tenant once, then share its cookie.
const email = `load-${Date.now()}@example.org`;
const reg = await fetch(`${base}/api/auth/register`, {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ email, password: "load-password-1", name: "Load", tenantName: "Load Org" }),
});
if (!reg.ok) {
  console.error(`setup failed: register ${reg.status} — is the API running at ${base}?`);
  process.exit(1);
}
const cookie = (reg.headers.get("set-cookie") ?? "").split(";")[0];

async function worker() {
  const health = [];
  const hot = [];
  let errors = 0;
  let rateLimited = 0;
  for (let i = 0; i < perWorker; i += 1) {
    const h = await timed(() => fetch(`${base}/healthz`));
    health.push(h.ms);
    if (h.status === 429) rateLimited += 1;
    else if (h.status !== 200) errors += 1;
    const o = await timed(() => fetch(`${base}/api/overview`, { headers: { cookie } }));
    hot.push(o.ms);
    if (o.status === 429) rateLimited += 1;
    else if (o.status !== 200) errors += 1;
  }
  return { health, hot, errors, rateLimited };
}

const started = performance.now();
const results = await Promise.all(Array.from({ length: concurrency }, () => worker()));
const elapsed = (performance.now() - started) / 1000;
const healthAll = results.flatMap((r) => r.health);
const hotAll = results.flatMap((r) => r.hot);
const errors = results.reduce((n, r) => n + r.errors, 0);
const rateLimited = results.reduce((n, r) => n + (r.rateLimited ?? 0), 0);
const total = healthAll.length + hotAll.length;

console.log(`load: ${concurrency} workers x ${perWorker} iters (${total} requests) in ${elapsed.toFixed(1)}s = ${(total / elapsed).toFixed(1)} req/s, errors=${errors}, rateLimited(429)=${rateLimited}`);
console.log("healthz  ", stats(healthAll));
console.log("overview ", stats(hotAll));
console.log(errors > 0 ? "LOAD TEST: FAILURES PRESENT" : "LOAD TEST: OK");
process.exitCode = errors > 0 ? 1 : 0;
