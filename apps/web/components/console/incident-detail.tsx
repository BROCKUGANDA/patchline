"use client";

import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, API_URL } from "../../lib/api";
import { relativeTime, statusLabel, statusTone } from "../../lib/domain";
import type { IncidentDetail } from "../../lib/types";
import { haptic, SignalLoader } from "../../components/ui";
import { categoryIcon } from "../../components/icons";
import { PageHead } from "../../components/shell";
import { useSession } from "../../lib/session";
import { hasRole } from "../../lib/domain";

const NEXT_ACTIONS: Record<string, { status: string; label: string; minRole?: "REVIEWER" }[]> = {
  NEW: [{ status: "TRIAGING", label: "Begin triage" }],
  TRIAGING: [{ status: "APPROVED", label: "Approve for dispatch" }, { status: "REJECTED", label: "Reject" }],
  AWAITING_REVIEW: [{ status: "APPROVED", label: "Approve for dispatch" }, { status: "REJECTED", label: "Reject" }],
  APPROVED: [{ status: "AWAITING_REVIEW", label: "Send back for review" }],
  ASSIGNED: [{ status: "IN_PROGRESS", label: "Mark work started" }],
  IN_PROGRESS: [{ status: "AWAITING_VERIFICATION", label: "Mark work completed" }],
  AWAITING_VERIFICATION: [],
  VERIFIED_RESOLVED: [{ status: "CLOSED", label: "Close", minRole: "REVIEWER" }, { status: "REOPENED", label: "Reopen", minRole: "REVIEWER" }],
  CLOSED: [{ status: "REOPENED", label: "Reopen", minRole: "REVIEWER" }],
  REOPENED: [{ status: "TRIAGING", label: "Begin triage" }],
  REJECTED: [{ status: "TRIAGING", label: "Reconsider" }],
  DUPLICATE_LINKED: [{ status: "REOPENED", label: "Reopen", minRole: "REVIEWER" }],
};

export function IncidentDetailView() {
  const params = useSearchParams();
  const id = params?.get("id");
  const { me } = useSession();
  const [incident, setIncident] = useState<IncidentDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [evidenceKind, setEvidenceKind] = useState("FIELD_REPORT");
  const [evidenceText, setEvidenceText] = useState("");
  const [verificationNotes, setVerificationNotes] = useState("");

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const res = await api<{ incident: IncidentDetail }>(`/api/incidents/${id}`);
      setIncident(res.incident);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function changeStatus(status: string) {
    if (!id) return;
    setBusy(true);
    try {
      await api(`/api/incidents/${id}/status`, { method: "POST", json: { status } });
      haptic(16);
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function addEvidence() {
    if (!id || evidenceText.trim().length < 3) return;
    setBusy(true);
    try {
      await api(`/api/incidents/${id}/evidence`, { method: "POST", json: { kind: evidenceKind, content: evidenceText } });
      setEvidenceText("");
      haptic(12);
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function uploadEvidence(file: File | null) {
    if (!id || !file) return;
    setBusy(true);
    setError(null);
    try {
      const form = new FormData();
      form.append("file", file);
      const res = await fetch(`${API_URL}/api/incidents/${id}/evidence/upload`, {
        method: "POST",
        credentials: "include",
        body: form,
      });
      if (!res.ok) {
        const data = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(data?.error ?? `Upload failed (${res.status})`);
      }
      haptic(12);
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function verify(outcome: "PASS" | "FAIL") {
    if (!id || verificationNotes.trim().length < 3) return;
    setBusy(true);
    try {
      await api(`/api/incidents/${id}/verification`, { method: "POST", json: { outcome, evidenceNotes: verificationNotes } });
      setVerificationNotes("");
      haptic([10, 40, 10]);
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (error && !incident) {
    return (
      <div className="notice bad" role="alert">
        {id ? `Could not load incident: ${error}` : "Choose an incident from the list."}
      </div>
    );
  }
  if (!incident) return <SignalLoader label="Loading incident" />;
  const Icon = categoryIcon(incident.category);
  const actions = NEXT_ACTIONS[incident.status] ?? [];
  const assetSuffix =
    incident.assetName && incident.assetName.toLowerCase() !== incident.locationText.toLowerCase()
      ? ` · ${incident.assetName}`
      : "";
  const steps = [
    { key: "NEW", label: "Reported", statuses: ["NEW", "REOPENED"] },
    { key: "TRIAGE", label: "Triage", statuses: ["TRIAGING"] },
    { key: "REVIEW", label: "Review", statuses: ["AWAITING_REVIEW", "APPROVED"] },
    { key: "ASSIGNED", label: "Assigned", statuses: ["ASSIGNED"] },
    { key: "WORK", label: "In progress", statuses: ["IN_PROGRESS", "AWAITING_VERIFICATION"] },
    { key: "DONE", label: "Verified", statuses: ["VERIFIED_RESOLVED", "CLOSED"] },
  ];
  const isBad = incident.status === "REJECTED" || incident.status === "DUPLICATE_LINKED";
  const currentStep = steps.findIndex((s) => s.statuses.includes(incident.status));

  return (
    <div className="stack">
      <PageHead
        eyebrow={`Incident ${incident.reference}`}
        title={incident.title}
        description={`${incident.locationText}${assetSuffix}`}
        actions={
          <>
            <span className={`severity ${incident.severity}`}>{incident.severity}</span>
            <span className={`badge ${statusTone(incident.status)}`}>{statusLabel(incident.status)}</span>
            {incident.isDemo && <span className="badge demo">DEMO DATA</span>}
          </>
        }
      />
      {error && <div className="notice bad" role="alert">{error}</div>}

      <section className="panel" aria-label="Incident lifecycle">
        <ol className="stepper">
          {steps.map((s, idx) => {
            const cls = isBad && idx === currentStep ? "bad" : idx < currentStep ? "done" : idx === currentStep ? "current" : "";
            return (
              <li key={s.key} className={cls} aria-current={idx === currentStep ? "step" : undefined}>
                <span className="pip" aria-hidden="true">{idx < currentStep ? "✓" : idx + 1}</span>
                {s.label}
              </li>
            );
          })}
          {isBad && (
            <li className="bad" aria-current="step">
              <span className="pip" aria-hidden="true">!</span>
              {statusLabel(incident.status)}
            </li>
          )}
        </ol>
      </section>

      <div className="detail-layout">
        <div className="stack">
          <section className="panel">
            <div className="panel-head">
              <h3><Icon size={16} /> Report evidence</h3>
              <span className="small muted">{incident.reports.length} individual report(s) preserved</span>
            </div>
            <div className="p-16 stack">
              {incident.reports.map((r, idx) => (
                <div key={r.id} className="panel p-16" style={{ background: "var(--surface)" }}>
                  <div className="row spread">
                    <div className="row gap-8">
                      <span className="badge muted">#{idx + 1} {r.source === "SEED" ? "SEEDED DEMO REPORT" : r.source}</span>
                      <span className={`severity ${r.severity}`}>{r.severity}</span>
                    </div>
                    <span className="tiny muted mono">{new Date(r.createdAt).toLocaleString()}</span>
                  </div>
                  <p style={{ margin: "8px 0" }}>{r.description}</p>
                  <div className="tiny muted">Location: {r.locationText} · Caller: {r.callerPhoneMasked ?? r.callerName ?? "withheld"}</div>
                </div>
              ))}
            </div>
          </section>

          {incident.correlations.length > 0 && (
            <section className="panel">
              <div className="panel-head">
                <h3>Correlation reasoning</h3>
                <span className="small muted">Deterministic scoring</span>
              </div>
              <div className="p-16 stack">
                {incident.correlations.map((c) => (
                  <div key={c.id} className="stack gap-4">
                    <div className="row spread">
                      <span className={`badge ${c.decision === "LINKED" ? "ok" : c.decision === "PROPOSED" ? "warn" : "muted"}`}>{c.decision} · score {c.score}</span>
                      <span className="tiny muted">{relativeTime(c.createdAt)}</span>
                    </div>
                    <ul className="small muted" style={{ margin: 0, paddingLeft: 18 }}>
                      {c.reasons.map((reason) => <li key={reason}>{reason}</li>)}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="panel">
            <div className="panel-head"><h3>Field evidence</h3><span className="small muted">Required before verification</span></div>
            <div className="p-16 stack">
              {incident.evidence.length === 0 && <div className="empty">No field evidence submitted yet.</div>}
              {incident.evidence.map((e) => (
                <div key={e.id} className="row spread panel p-16" style={{ background: "var(--surface)" }}>
                  <div>
                    <span className="badge muted">{e.kind}</span>
                    <p style={{ margin: "6px 0 0" }}>{e.content}</p>
                  </div>
                  <span className="tiny muted">{e.submittedBy} · {relativeTime(e.createdAt)}</span>
                </div>
              ))}
              <div className="row gap-8 mt-8 wrap" style={{ alignItems: "stretch" }}>
                <select className="select" style={{ width: 160, flex: "none" }} value={evidenceKind} onChange={(e) => setEvidenceKind(e.target.value)} aria-label="Evidence kind">
                  <option value="FIELD_REPORT">Field report</option>
                  <option value="NOTE">Note</option>
                  <option value="PHOTO_URL">Photo URL</option>
                  <option value="DOCUMENT_URL">Document URL</option>
                </select>
                <input className="input grow" style={{ minWidth: 220 }} placeholder="What did the field see? (required for verification)" value={evidenceText} onChange={(e) => setEvidenceText(e.target.value)} aria-label="Evidence content" />
                <button className="btn" disabled={busy || evidenceText.trim().length < 3} onClick={() => void addEvidence()}>Attach</button>
                <label className="btn" style={{ cursor: busy ? "wait" : "pointer" }}>
                  Upload photo/PDF
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,application/pdf,text/plain"
                    style={{ display: "none" }}
                    disabled={busy}
                    aria-label="Upload evidence file"
                    onChange={(e) => void uploadEvidence(e.target.files?.[0] ?? null)}
                  />
                </label>
              </div>
            </div>
          </section>

          <section className="panel">
            <div className="panel-head"><h3>Audit timeline</h3><span className="small muted">Immutable operational history</span></div>
            <div className="p-16">
              <ol className="timeline">
                {incident.timeline.map((e) => (
                  <li key={e.id} className="timeline-item">
                    <span className="node" />
                    <div className="body">
                      <strong>{e.action.replace(/_/g, " ").toLowerCase()}</strong>
                      <small className="mono">{e.actorType} · {e.actorName} · {new Date(e.createdAt).toLocaleString()}</small>
                      {e.detail && <p>{e.detail}</p>}
                    </div>
                  </li>
                ))}
              </ol>
            </div>
          </section>
        </div>

        <div className="stack">
          <section className="panel p-16 stack">
            <span className="eyebrow">Lifecycle</span>
            <div className="row gap-8 wrap">
              {actions.length === 0 && <span className="small muted">No direct transitions. Dispatch or verification decides the next step.</span>}
              {actions.map((a) => {
                const allowed = !a.minRole || hasRole(me?.role, a.minRole);
                return (
                  <button key={a.status} className={`btn ${a.status === "REJECTED" ? "danger" : "primary"}`} disabled={busy || !allowed} onClick={() => void changeStatus(a.status)} title={!allowed ? `Requires ${a.minRole}` : undefined}>
                    {a.label}
                  </button>
                );
              })}
            </div>
            {incident.status === "AWAITING_VERIFICATION" && (
              <div className="stack">
                <div className="divider" />
                <span className="eyebrow">Verification (reviewer only)</span>
                <textarea className="textarea" rows={3} placeholder="Reviewer notes: what evidence was checked" value={verificationNotes} onChange={(e) => setVerificationNotes(e.target.value)} aria-label="Verification notes" />
                <div className="row gap-8">
                  <button className="btn primary" disabled={busy || !hasRole(me?.role, "REVIEWER") || verificationNotes.trim().length < 3} onClick={() => void verify("PASS")}>Verify resolved</button>
                  <button className="btn danger" disabled={busy || !hasRole(me?.role, "REVIEWER") || verificationNotes.trim().length < 3} onClick={() => void verify("FAIL")}>Verification failed</button>
                </div>
              </div>
            )}
          </section>

          <section className="panel">
            <div className="panel-head"><h3>Assignments</h3></div>
            <div className="p-16 stack">
              {incident.assignments.length === 0 && <span className="small muted">No team assigned.</span>}
              {incident.assignments.map((a) => (
                <div key={a.id} className="stack gap-4">
                  <div className="row spread">
                    <strong className="small">{a.teamName}</strong>
                    <span className="badge teal">{statusLabel(a.status)}</span>
                  </div>
                  <div className="tiny muted">
                    Approved by {a.approvedBy ?? "—"} · Work order {a.externalRef ?? "none"}
                    {a.externalAdapter?.includes("demo") && <span className="badge demo" style={{ marginLeft: 6 }}>SIMULATED EXTERNAL</span>}
                  </div>
                </div>
              ))}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head"><h3>Notifications</h3></div>
            <div className="p-16 stack">
              {incident.notifications.length === 0 && <span className="small muted">No SMS sent.</span>}
              {incident.notifications.map((n) => (
                <div key={n.id} className="stack gap-4">
                  <div className="row spread">
                    <span className="badge muted">{n.kind}</span>
                    <span className={`badge ${n.status === "DELIVERED" ? "ok" : n.status === "FAILED" || n.status === "UNDELIVERED" ? "bad" : n.status === "SUPPRESSED" ? "warn" : "muted"}`}>{n.status}</span>
                  </div>
                  <div className="small">{n.body}</div>
                  <div className="tiny muted">to {n.toPhoneMasked} · attempts {n.attempts}{n.lastError ? ` · ${n.lastError}` : ""}</div>
                </div>
              ))}
            </div>
          </section>

          <section className="panel">
            <div className="panel-head"><h3>Verification records</h3></div>
            <div className="p-16 stack">
              {incident.verifications.length === 0 && <span className="small muted">Not verified.</span>}
              {incident.verifications.map((v) => (
                <div key={v.id} className="stack gap-4">
                  <span className={`badge ${v.outcome === "PASS" ? "ok" : "bad"}`}>{v.outcome}</span>
                  <span className="small">{v.evidenceNotes}</span>
                  <span className="tiny muted">{v.verifiedBy} · {relativeTime(v.createdAt)}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
