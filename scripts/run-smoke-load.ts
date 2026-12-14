/**
 * One-process smoke + load harness (T-094/T-077 evidence).
 * Migrates an in-memory DB, boots the real API on an ephemeral port,
 * runs scripts/smoke.mjs + scripts/load-test.mjs against it, then exits
 * with the combined status. Usage: npx tsx scripts/run-smoke-load.ts
 */
process.env.PGLITE_DIR = ":memory:";
process.env.DATABASE_URL = "";
process.env.TWILIO_ACCOUNT_SID = "";
process.env.TWILIO_AUTH_TOKEN = "";
process.env.OPENAI_API_KEY = "";
process.env.DEMO_MODE = "true";
process.env.PORT = "0";

const { execFile } = await import("node:child_process");
const { promisify } = await import("node:util");
const execFileAsync = promisify(execFile);
console.log("boot: importing database…");
const { getDbHandle, migrate, closeDb } = await import("@patchline/database");
await getDbHandle();
await migrate();
console.log("boot: migrated, building server…");
const { buildServer } = await import("../apps/api/src/server.ts");
const app = await buildServer({ logger: false });
console.log("boot: listening on 3137…");
await app.listen({ port: 3137, host: "127.0.0.1" });
const base = "http://127.0.0.1:3137";
console.log(`api listening at ${base}`);

let status = 0;
for (const args of [
  ["scripts/smoke.mjs", base],
  ["scripts/load-test.mjs", base, "8", "25"],
]) {
  try {
    // Async spawn: the API server lives in THIS process, so a sync spawn
    // would deadlock its event loop.
    const { stdout, stderr } = await execFileAsync(process.execPath, args);
    process.stdout.write(stdout);
    process.stderr.write(stderr);
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string };
    if (e.stdout) process.stdout.write(e.stdout);
    if (e.stderr) process.stderr.write(e.stderr);
    status = 1;
  }
}

await app.close();
await closeDb();
console.log(status === 0 ? "SMOKE+LOAD: OK" : "SMOKE+LOAD: FAILURES");
process.exit(status);
