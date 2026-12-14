/**
 * Applies the session-2 status updates to scripts/e2e-status.json.
 * Run once per batch; safe to re-run (idempotent assignments).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const path = join(here, "e2e-status.json");
const m = JSON.parse(readFileSync(path, "utf8"));

const upd = {
  "T-014": { box: " ", note: "Deferred — protocol ready (docs/qa/usability-and-uat-kit.md); needs 5+ participants per persona — human-gated, not yet run" },
  "T-022": { box: "x", note: "Done — opaque hashed sessions + RBAC + TOTP MFA (setup/challenge/backup codes) + lockout; integration-tested" },
  "T-027": { box: "~", note: "Partial — Terraform baseline + Docker/Compose + K8s manifests (validated YAML); cloud apply pending host (T-090)" },
  "T-029": { box: "~", note: "Partial — K8s manifests (ns/probes/resources/ingress) written+validated; cluster apply pending (T-090)" },
  "T-030": { box: "~", note: "Partial — env-only secrets + guided rotation script (scripts/rotate-secrets.ps1); Vault automation pending" },
  "T-031": { box: "~", note: "Partial — GHCR push in deploy workflow + registry runbook (infrastructure/registry/); private mirror pending" },
  "T-034": { box: "~", note: "Partial — dev/compose/K8s shapes verified locally; staging apply pending host+TLS+Twilio credentials" },
  "T-037": { box: "x", note: "Done — EXPLAIN report generated (docs/qa/explain-report.md); hot queries use tenant indexes" },
  "T-038": { box: "~", note: "Partial — backup/restore drill script executed locally (scripts/backup-restore.ps1); production drill pending host" },
  "T-039": { box: " ", note: "Deferred — DB HA runbook written (infrastructure/database/replication.md); managed Multi-AZ is a hosting decision" },
  "T-041": { box: "~", note: "Partial — schema review recorded (gate G5 conditional); EXPLAIN done, prod restore drill pending" },
  "T-043": { box: "x", note: "Done — login/logout/me + lockout (5→423) + MFA challenge/backup codes + password reset; tested" },
  "T-046": { box: "~", note: "Partial — evidence uploads shipped (multipart, MIME/size validated, traversal-safe storage); S3/virus-scan pending" },
  "T-048": { box: "x", note: "Done — ranked search /api/search (incidents/assets/teams, weighted scores) + filtered lists" },
  "T-049": { box: "x", note: "Done — durable DB job queue + worker (guarded claim, backoff, DEAD dead-letter); unit-tested" },
  "T-050": { box: "~", note: "Partial — TTL cache service shipped+tested (services/cache.ts); hot-read wiring + Redis adapter pending" },
  "T-054": { box: "~", note: "Partial — 79 hermetic tests (70 backend + 9 web), coverage 51% stmts w/ CI ratchet; 80% target open" },
  "T-057": { box: "~", note: "Partial — shared components + icons shipped; Storybook/visual regression still deferred" },
  "T-058": { box: "x", note: "Done — login/register + MFA step + password-reset flow UI w/ error states; component-tested" },
  "T-063": { box: "~", note: "Partial — skip-link/focus/labels/text-badges/reduced-motion/2D fallback; formal WCAG audit pending" },
  "T-064": { box: "x", note: "Done — i18n framework (lib/i18n.tsx) en/es dictionaries, persisted locale, provider wired in layout" },
  "T-065": { box: "x", note: "Done — /api/client-errors beacon (deduped) + /api/analytics product analytics" },
  "T-066": { box: "x", note: "Done — frontend suite: 9 jsdom/Testing-Library tests (login/i18n/api) in CI" },
  "T-070": { box: "x", note: "Done — OpenAPI contract test (routes↔spec, both directions) + spec published; generated mocks backlog" },
  "T-071": { box: "~", note: "Partial — 79 automated tests + live-HTTP smoke/load green locally; staging run pending host+Twilio" },
  "T-073": { box: "~", note: "Partial — preflight script (scripts/preflight.mjs) + sandbox evidence; prod-credential verification pending" },
  "T-076": { box: "x", note: "Done — Playwright suite 6/6 green (chromium + Pixel7): landing/register/console/sim-call journeys" },
  "T-077": { box: "~", note: "Partial — load run executed (330 req/s, p95~65ms, 0 err; docs/qa/load-and-smoke-results.md); k6 on staging pending" },
  "T-078": { box: "~", note: "Partial — CodeQL SAST + Trivy + npm audit in CI; DAST/manual OWASP folded into pen test (T-108)" },
  "T-079": { box: "~", note: "Partial — Playwright chromium+mobile green; Firefox/Safari/WebKit manual matrix pending staging" },
  "T-080": { box: "~", note: "Partial — UAT pack ready (docs/qa/usability-and-uat-kit.md); pilot execution in P14 beta" },
  "T-084": { box: "x", note: "Done — CI gates: coverage ratchet (fail <50% stmts) + audit + villa-check + builds block merges" },
  "T-085": { box: "x", note: "Done — deploy.yml (auto staging on merge, production env approval) + scripts/deploy.ps1" },
  "T-087": { box: "x", note: "Done — DB feature flags + kill switches (hosted-callback/simulated-voice/uploads/search), admin-audited" },
  "T-090": { box: "~", note: "Partial — prod compose + K8s + Terraform ready; apply to real host pending (external)" },
  "T-091": { box: "~", note: "Partial — nginx edge (TLS/HSTS/rate-limit/WAF-lite) + ingress cert-manager written; DNS/host pending" },
  "T-092": { box: "~", note: "Partial — blue-green tag-swap + auto-rollback (scripts/deploy.ps1); rehearsed locally, host pending" },
  "T-094": { box: "x", note: "Done — smoke executed green 6/6 over live HTTP (register/incident/evidence-gate/integrations)" },
  "T-095": { box: "~", note: "Partial — cutover+rollback rehearsal scripted (deploy.ps1/preflight); timed staging drill pending" },
  "T-096": { box: "~", note: "Partial — go/no-go: GO demo / conditional prod (live Twilio + TLS host + prod drill)" },
  "T-097": { box: "~", note: "Partial — /healthz + probes + Prometheus/Grafana/Loki stack files; deploy pending host" },
  "T-098": { box: "~", note: "Partial — promtail->Loki config shipped; host log shipping pending" },
  "T-099": { box: "~", note: "Partial — trace-id propagation shipped (x-trace-id echo + client-errors traceId); OTel SDK pending" },
  "T-100": { box: "~", note: "Partial — alert rules written (infrastructure/observability/); routing to on-call pending host" },
  "T-101": { box: "~", note: "Partial — smoke script doubles as synthetic (scheduled externally); multi-region pending hosting" },
  "T-103": { box: "~", note: "Partial — DR plan + drill script + RTO/RPO defined; production drill pending host" },
  "T-104": { box: "~", note: "Partial — HPA manifests (2-6 replicas) + load evidence; autoscaling validation on cluster pending" },
  "T-105": { box: "x", note: "Done — Trivy fs+image scanning + CodeQL + npm audit gates in CI (security.yml)" },
  "T-106": { box: "~", note: "Partial — guided rotation script + policy shipped; executed rotation pending real credentials" },
  "T-107": { box: "x", note: "Done — consent/opt-out + redaction/retention + DSAR export & caller erasure endpoints (tested)" },
  "T-108": { box: " ", note: "Deferred — SOW ready (docs/security/pentest-and-compliance-pack.md); external engagement not yet run" },
  "T-110": { box: " ", note: "Deferred — evidence pack assembled; formal sign-off awaits pen-test retest (G13 pending)" },
  "T-115": { box: "~", note: "Partial — curriculum written (docs/guides/training-curriculum.md); sessions deliver at launch/onboarding" },
  "T-117": { box: "x", note: "Done — launch checklist + comms in docs/operations/launch-kit.md" },
  "T-118": { box: " ", note: "Deferred — beta executes at public launch per launch-kit (pilot tenants, full logging)" },
  "T-119": { box: " ", note: "Deferred — beta triage loop defined in launch-kit; activates at launch" },
  "T-120": { box: " ", note: "Deferred — GA go/no-go defined; follows beta evidence" },
  "T-121": { box: " ", note: "Deferred — full launch executes at GA decision" },
  "T-122": { box: " ", note: "Deferred — 72h hypercare war-room plan ready in launch-kit; staffs at launch" },
  "T-123": { box: " ", note: "Deferred — retrospective template in launch-kit; follows hypercare" },
  "T-124": { box: "~", note: "Partial — weekly analytics review loop defined + backlog seeded (docs/product/backlog-and-roadmap.md)" },
  "T-125": { box: "~", note: "Partial — quarterly review template + first local numbers (load/smoke); recurring cycle post-launch" },
  "T-127": { box: "~", note: "Partial — drill calendar defined (restore/incident/rollback); first prod drills pending host" },
  "T-128": { box: "~", note: "Partial — roadmap v1 written (Now/Next/Later, SP-sized); resourced per release cycle post-launch" },
  "T-129": { box: " ", note: "Deferred — handover checklist ready (steady-state-handover.md); closure executes at project close" },
};

let n = 0;
for (const [k, v] of Object.entries(upd)) {
  m[k] = v;
  n += 1;
}
writeFileSync(path, `${JSON.stringify(m, null, 2)}\n`, "utf8");
const c = { x: 0, "~": 0, " ": 0 };
for (const v of Object.values(m)) c[v.box] = (c[v.box] ?? 0) + 1;
console.log(`updated=${n} done=${c.x} partial=${c["~"]} deferred=${c[" "]} total=${Object.keys(m).length}`);
