/**
 * EXPLAIN report for hot queries (T-037). Runs against the configured DB
 * (PGlite :memory: by default, or DATABASE_URL). Writes docs/qa/explain-report.md.
 * Usage: npx tsx scripts/explain-report.ts
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { sql } from "drizzle-orm";

process.env.PGLITE_DIR = process.env.PGLITE_DIR ?? ":memory:";
process.env.DATABASE_URL = process.env.DATABASE_URL ?? "";

const { getDbHandle, migrate, closeDb } = await import("@patchline/database");
const handle = await getDbHandle();
await migrate();
const db = handle.db;

const tenantProbe = "00000000-0000-0000-0000-000000000000";
const queries: Array<[string, ReturnType<typeof sql>]> = [
  [
    "Incidents by tenant + status (list)",
    sql`EXPLAIN SELECT id, reference, title FROM incidents WHERE tenant_id = ${tenantProbe} AND status = 'NEW' ORDER BY created_at DESC LIMIT 50`,
  ],
  [
    "Incidents by tenant + created window (analytics)",
    sql`EXPLAIN SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS d, count(*) FROM incidents WHERE tenant_id = ${tenantProbe} GROUP BY 1`,
  ],
  [
    "Reports by incident (detail)",
    sql`EXPLAIN SELECT * FROM incident_reports WHERE incident_id = ${tenantProbe}`,
  ],
  [
    "Conversation events by call + seq (transcript)",
    sql`EXPLAIN SELECT seq, event_type, text FROM conversation_events WHERE call_id = ${tenantProbe} ORDER BY seq`,
  ],
  [
    "Notifications by tenant + status (retry sweep)",
    sql`EXPLAIN SELECT * FROM notifications WHERE tenant_id = ${tenantProbe} AND status = 'FAILED' AND attempts < 3`,
  ],
  [
    "Audit by tenant + created (review)",
    sql`EXPLAIN SELECT * FROM audit_events WHERE tenant_id = ${tenantProbe} ORDER BY created_at DESC LIMIT 50`,
  ],
  [
    "Assets by tenant + category",
    sql`EXPLAIN SELECT id, code, name FROM infrastructure_assets WHERE tenant_id = ${tenantProbe} AND category = 'WATER'`,
  ],
  [
    "Jobs due (worker claim)",
    sql`EXPLAIN SELECT * FROM jobs WHERE status = 'QUEUED' AND run_at <= now() ORDER BY run_at LIMIT 20`,
  ],
];

const lines: string[] = [
  "# EXPLAIN Report (T-037)",
  "",
  `Generated ${new Date().toISOString()} against mode=\`${handle.mode}\` (empty tables; plans show index usage, not under-load timings).`,
  "",
];

for (const [name, query] of queries) {
  const res = await db.execute(query);
  const rows = res.rows as Array<Record<string, string>>;
  const plan = rows.map((r) => Object.values(r)[0]).join("\n");
  const usesIndex = /index/i.test(plan) && !/seq scan on (incidents|incident_reports|conversation_events|notifications|audit_events|infrastructure_assets|jobs)($| )/i.test(plan.replace(/Index Scan using \w+ on \w+/, "INDEXED"));
  lines.push(`## ${name}`, "", "```text", plan.trim(), "```", "", `Uses index: ${usesIndex ? "yes" : "check plan above"}`, "");
}

const out = join(process.cwd(), "docs", "qa", "explain-report.md");
writeFileSync(out, lines.join("\n"), "utf8");
console.log(`wrote ${out}`);
await closeDb();
