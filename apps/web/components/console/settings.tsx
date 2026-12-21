"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { hasRole } from "../../lib/domain";
import { useHapticsEnabled } from "../../components/ui";
import { useSession } from "../../lib/session";
import { PageHead } from "../../components/shell";

interface TenantInfo {
  tenant: { id: string; name: string; slug: string } | null;
  settings: Record<string, unknown>;
}

interface Member {
  id: string;
  name: string;
  email: string;
  role: string;
}

interface PhoneNumber {
  id: string;
  e164: string;
  label: string;
  active: boolean;
}

interface Scenario {
  id: string;
  key: string;
  label: string;
  description: string;
}

export function Settings() {
  const { me } = useSession();
  const [haptics, setHaptics] = useHapticsEnabled();
  const [info, setInfo] = useState<TenantInfo | null>(null);
  const [members, setMembers] = useState<Member[]>([]);
  const [numbers, setNumbers] = useState<PhoneNumber[]>([]);
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [newNumber, setNewNumber] = useState("");
  const [policy, setPolicy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [t, m, n, s] = await Promise.all([
        api<TenantInfo>("/api/tenant"),
        api<{ members: Member[] }>("/api/members"),
        api<{ numbers: PhoneNumber[] }>("/api/phone-numbers"),
        api<{ scenarios: Scenario[] }>("/api/demo/scenarios"),
      ]);
      setInfo(t);
      setMembers(m.members);
      setNumbers(n.numbers);
      setScenarios(s.scenarios);
      const wp = t.settings.workflowPolicy;
      setPolicy(Boolean(wp && typeof wp === "object" && "requireReviewerApproval" in wp && wp.requireReviewerApproval === true));
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const isAdmin = hasRole(me?.role, "ADMIN");

  async function addNumber(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/api/phone-numbers", { method: "POST", json: { e164: newNumber, label: "Reporting line" } });
      setNewNumber("");
      await load();
      setMessage("Number registered. Point its Twilio voice webhook at /voice/inbound.");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function savePolicy(value: boolean) {
    setPolicy(value);
    try {
      await api("/api/tenant/settings", { method: "PUT", json: { workflowPolicy: { requireReviewerApproval: value } } });
      setMessage("Workflow policy saved.");
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function resetDemo() {
    try {
      const res = await api<{ note: string }>("/api/demo/reset", { method: "POST" });
      setMessage(res.note);
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="stack">
      <PageHead eyebrow="Administration" title="Settings" description="Organisation, phone numbers, people, workflow policy and demonstration controls." />
      {message && <div className="notice ok" role="status">{message}</div>}
      {error && <div className="notice bad" role="alert">{error}</div>}

      <div className="grid cols-2" style={{ alignItems: "start" }}>
        <section className="panel">
          <div className="panel-head"><h3>Organisation</h3></div>
          <div className="p-16 stack">
            <div className="row spread"><span className="muted small">Name</span><strong>{info?.tenant?.name ?? "…"}</strong></div>
            <div className="row spread"><span className="muted small">Slug</span><code>{info?.tenant?.slug ?? "…"}</code></div>
            <div className="row spread"><span className="muted small">Your role</span><span className="badge ok">{me?.role}</span></div>
            <div className="row spread"><span className="muted small">Session security</span><span className="badge ok">httpOnly cookie</span></div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head"><h3>Workflow policy</h3></div>
          <div className="p-16 stack">
            <label className="row gap-8 small" style={{ alignItems: "flex-start" }}>
              <input type="checkbox" checked={policy} disabled={!isAdmin} onChange={(e) => void savePolicy(e.target.checked)} />
              <span>Require a reviewer or admin (not the proposing operator) to approve dispatches. Recommended for real operations.</span>
            </label>
            <div className="divider" />
            <span className="tiny muted">Roles: ADMIN manages everything; REVIEWER verifies repairs and approves dispatch; OPERATOR handles incidents and proposes dispatch; FIELD submits evidence; VIEWER reads only.</span>
            <div className="divider" />
            <label className="row gap-8 small">
              <input type="checkbox" checked={haptics} onChange={(e) => setHaptics(e.target.checked)} />
              <span>Haptic feedback on supported devices (optional; desktop unaffected)</span>
            </label>
            <div className="divider" />
            <div className="row spread small"><span className="muted">Reduced motion</span><span className="muted">Follows your system setting automatically</span></div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head"><h3>Phone numbers</h3></div>
          <div className="p-16 stack">
            {numbers.length === 0 && <span className="small muted">No numbers registered. Inbound calls are rejected until one is.</span>}
            {numbers.map((n) => (
              <div key={n.id} className="row spread">
                <span className="mono">{n.e164}</span>
                <span className="tiny muted">{n.label} · {n.active ? "active" : "inactive"}</span>
              </div>
            ))}
            {isAdmin && (
              <form className="row gap-8" onSubmit={addNumber}>
                <input className="input grow" placeholder="+15551234567" value={newNumber} onChange={(e) => setNewNumber(e.target.value)} aria-label="Phone number" />
                <button className="btn" type="submit">Add</button>
              </form>
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head"><h3>People</h3></div>
          <div className="p-16 stack">
            {members.map((m) => (
              <div key={m.id} className="row spread">
                <div>
                  <div className="small">{m.name}</div>
                  <div className="tiny muted">{m.email}</div>
                </div>
                <select
                  className="select"
                  style={{ width: 130 }}
                  value={m.role}
                  disabled={!isAdmin}
                  aria-label={`Role for ${m.name}`}
                  onChange={(e) => void api(`/api/members/${m.id}/role`, { method: "PATCH", json: { role: e.target.value } }).then(load).catch((err: Error) => setError(err.message))}
                >
                  {["ADMIN", "REVIEWER", "OPERATOR", "FIELD", "VIEWER"].map((r) => <option key={r} value={r}>{r}</option>)}
                </select>
              </div>
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head"><h3>Demonstration</h3></div>
          <div className="p-16 stack">
            {scenarios.map((s) => (
              <div key={s.id} className="stack gap-4">
                <strong className="small">{s.label}</strong>
                <span className="tiny muted">{s.description}</span>
              </div>
            ))}
            {isAdmin && (
              <button className="btn" onClick={() => void resetDemo()}>Reset demonstration data</button>
            )}
            <span className="tiny muted">Reset restores demo assets/incidents only; real (non-demo) records are untouched.</span>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head"><h3>Data & audit</h3></div>
          <div className="p-16 stack small muted">
            <span>Audit records are append-only and never modified or deleted.</span>
            <span>Call recordings are disabled by default: no audio is stored without separate consent and retention controls.</span>
            <span>Transcripts are stored with phone numbers redacted.</span>
            <span>Retention is configurable per tenant; see the operations documentation.</span>
          </div>
        </section>
      </div>
    </div>
  );
}
