"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { hasRole } from "../../lib/domain";
import { useSession } from "../../lib/session";
import type { IntegrationStatus } from "../../lib/types";
import { SignalLoader } from "../../components/ui";
import { PageHead } from "../../components/shell";

const MODE_BADGE: Record<IntegrationStatus["mode"], string> = {
  LIVE: "ok",
  DEMO: "demo",
  SANDBOX: "warn",
  DISABLED: "muted",
};

const SETUP_GUIDE: Record<string, string[]> = {
  "twilio-voice": [
    "Create a Twilio account and buy a voice-capable number.",
    "Set TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN and TWILIO_PHONE_NUMBER.",
    "Point the number's Voice webhook at POST {API}/voice/inbound.",
    "Register the number for your organisation in Settings → Phone numbers.",
  ],
  "twilio-messaging": [
    "Enable Messaging on the same Twilio number (or set TWILIO_MESSAGING_NUMBER).",
    "Status callbacks are sent to {API}/webhooks/twilio/message-status.",
    "Callers must give explicit consent before any SMS is sent.",
  ],
  openai: [
    "Set OPENAI_API_KEY (and optionally OPENAI_MODEL, OPENAI_BASE_URL).",
    "Without a key the voice agent uses the rule-based fallback, clearly labelled here.",
  ],
  database: [
    "Set DATABASE_URL for PostgreSQL, or leave unset to use embedded PGlite.",
    "Run `npm run db:migrate` then `npm run db:seed`.",
  ],
  "work-orders": [
    "Set WORK_ORDER_BASE_URL, WORK_ORDER_TOKEN and WORK_ORDER_TENANT_KEY to use a real REST work-order system.",
    "Without configuration the demonstration adapter is used and every reference is prefixed DEMO-WO.",
  ],
};

export function Integrations() {
  const { me } = useSession();
  const [items, setItems] = useState<IntegrationStatus[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState<string | null>(null);
  const [checkResult, setCheckResult] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    try {
      const res = await api<{ integrations: IntegrationStatus[] }>("/api/integrations");
      setItems(res.integrations);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function check(key: string) {
    setChecking(key);
    try {
      const res = await api<{ healthy: boolean; detail: string }>(`/api/integrations/${key}/check`, { method: "POST" });
      setCheckResult((r) => ({ ...r, [key]: `${res.healthy ? "Healthy" : "Unhealthy"}: ${res.detail}` }));
      await load();
    } catch (err) {
      setCheckResult((r) => ({ ...r, [key]: (err as Error).message }));
    } finally {
      setChecking(null);
    }
  }

  if (error) return <div className="badge bad">{error}</div>;
  if (!items) return <SignalLoader label="Probing integrations" />;

  return (
    <div className="stack">
      <PageHead
        eyebrow="Integrations"
        title="Connections & diagnostics"
        description="Every integration shows its real configuration state and a live health probe where one exists. No green badge without an actual check."
      />
      <div className="stack gap-12">
        {items.map((it) => (
          <section key={it.key} className="panel">
            <div className="panel-head">
              <div className="row gap-8">
                <h3>{it.name}</h3>
                <span className={`badge ${MODE_BADGE[it.mode]}`}>{it.mode}</span>
                <span className={`badge ${it.configured ? "ok" : "muted"}`}>{it.configured ? "Configured" : "Not configured"}</span>
                {it.healthy === true && <span className="badge ok">Probe healthy</span>}
                {it.healthy === false && <span className="badge bad">Probe failed</span>}
                {it.healthy === null && <span className="badge muted">No live probe</span>}
              </div>
              {["openai", "twilio-messaging", "work-orders"].includes(it.key) && (
                <button className="btn" disabled={checking === it.key || !hasRole(me?.role, "OPERATOR")} onClick={() => void check(it.key)}>
                  {checking === it.key ? "Checking…" : "Run health check"}
                </button>
              )}
            </div>
            <div className="p-16 stack gap-8">
              <p className="small" style={{ margin: 0 }}>{it.detail}</p>
              {checkResult[it.key] && <div className="small mono" style={{ color: "var(--electric-teal)" }}>{checkResult[it.key]}</div>}
              {SETUP_GUIDE[it.key] && (
                <details>
                  <summary className="small muted" style={{ cursor: "pointer" }}>Configuration guide</summary>
                  <ol className="small muted" style={{ paddingLeft: 18, margin: "8px 0 0" }}>
                    {SETUP_GUIDE[it.key]!.map((line) => <li key={line}>{line}</li>)}
                  </ol>
                </details>
              )}
            </div>
          </section>
        ))}
      </div>
      <section className="panel p-16 stack gap-8">
        <div className="eyebrow">Integration logs</div>
        <IntegrationLogs />
      </section>
    </div>
  );
}

function IntegrationLogs() {
  const [logs, setLogs] = useState<{ id: string; action: string; detail: string; createdAt: string }[]>([]);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<{ logs: { id: string; action: string; detail: string; createdAt: string }[] }>("/api/integration-logs")
      .then((r) => setLogs(r.logs))
      .catch((err: Error) => setError(err.message));
  }, []);
  if (error) return <span className="small muted">{error}</span>;
  if (logs.length === 0) return <span className="small muted">No integration events recorded.</span>;
  return (
    <table className="table">
      <thead><tr><th>Action</th><th>Detail</th><th>When</th></tr></thead>
      <tbody>
        {logs.map((l) => (
          <tr key={l.id}><td className="mono">{l.action}</td><td>{l.detail}</td><td className="muted nowrap">{new Date(l.createdAt).toLocaleString()}</td></tr>
        ))}
      </tbody>
    </table>
  );
}
