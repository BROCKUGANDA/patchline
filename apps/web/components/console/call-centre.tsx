"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { relativeTime, statusLabel } from "../../lib/domain";
import type { CallDetail, CallRowDTO } from "../../lib/types";
import { EmptyState, SignalLoader } from "../../components/ui";
import { IconPhone } from "../../components/icons";
import { PageHead } from "../../components/shell";
import { useEventStream, useSession } from "../../lib/session";
import { hasRole } from "../../lib/domain";

export function CallCentre() {
  const { me } = useSession();
  const [calls, setCalls] = useState<CallRowDTO[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<CallDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [simText, setSimText] = useState("There is no water coming from the pump at the North Gate community hall\nYes, please file it");
  const [simPhone, setSimPhone] = useState("+15550100009");
  const [simBusy, setSimBusy] = useState(false);
  const [simResult, setSimResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadCalls = useCallback(async () => {
    try {
      const res = await api<{ calls: CallRowDTO[] }>("/api/calls");
      setCalls(res.calls);
      setSelected((cur) => cur ?? res.calls[0]?.id ?? null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  const loadDetail = useCallback(async (id: string) => {
    try {
      setDetail(await api<CallDetail>(`/api/calls/${id}`));
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void loadCalls();
  }, [loadCalls]);

  useEffect(() => {
    if (selected) void loadDetail(selected);
  }, [selected, loadDetail]);

  useEventStream(() => {
    void loadCalls();
    if (selected) void loadDetail(selected);
  });

  async function simulate() {
    setSimBusy(true);
    setSimResult(null);
    try {
      const utterances = simText.split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
      const res = await api<{ reply: string; incidentId: string | null; note: string }>("/api/dev/calls", {
        method: "POST",
        json: { utterances, callerPhone: simPhone },
      });
      setSimResult(`${res.reply}${res.incidentId ? ` (incident created)` : ""}`);
      await loadCalls();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSimBusy(false);
    }
  }

  async function handoff() {
    if (!selected) return;
    try {
      await api(`/api/calls/${selected}/handoff`, { method: "POST" });
      await loadDetail(selected);
    } catch (err) {
      setError((err as Error).message);
    }
  }

  return (
    <div className="stack">
      <PageHead
        eyebrow="Voice operations"
        title="Call centre"
        description="Live call sessions, transcripts and agent tool activity. Transcripts are redacted for phone numbers before storage."
        actions={<span className="badge live"><IconPhone size={12} /> Twilio Conversation Relay</span>}
      />
      {error && <div className="badge bad" role="alert">{error}</div>}

      <div className="grid" style={{ gridTemplateColumns: "minmax(0, 340px) minmax(0, 1fr)", alignItems: "start" }}>
        <div className="stack">
          {hasRole(me?.role, "OPERATOR") && (
            <section className="panel">
              <div className="panel-head">
                <h3>Simulate a call</h3>
                <span className="badge demo">NOT A REAL CALL</span>
              </div>
              <div className="p-16 stack">
                <p className="small muted" style={{ margin: 0 }}>
                  Runs each line as a caller turn through the same voice session, agent and incident code as a
                  Twilio call. No telephone is involved; results are marked simulated.
                </p>
                <textarea className="textarea" rows={3} value={simText} onChange={(e) => setSimText(e.target.value)} aria-label="Caller utterance" />
                <input className="input" value={simPhone} onChange={(e) => setSimPhone(e.target.value)} aria-label="Caller phone" placeholder="Caller phone (+E.164)" />
                <button className="btn primary" disabled={simBusy || simText.trim().length < 3} onClick={() => void simulate()}>
                  {simBusy ? "Running call…" : "Run simulated call"}
                </button>
                {simResult && <div className="small" style={{ color: "var(--electric-teal)" }}>Agent: {simResult}</div>}
              </div>
            </section>
          )}

          <section className="panel">
            <div className="panel-head"><h3>Recent calls</h3><span className="small muted">{calls.length}</span></div>
            <div className="p-16 stack gap-8" style={{ maxHeight: 480, overflowY: "auto" }}>
              {loading && <SignalLoader label="Loading calls" />}
              {!loading && calls.length === 0 && <EmptyState title="No calls yet" hint="Dial the Twilio number, or run a simulated call." />}
              {calls.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelected(c.id)}
                  className="panel p-16"
                  style={{ textAlign: "left", cursor: "pointer", background: selected === c.id ? "var(--surface-2)" : "var(--surface)", borderColor: selected === c.id ? "var(--electric-teal)" : undefined }}
                >
                  <div className="row spread">
                    <span className="mono small">{c.callSid.startsWith("SIM-") ? "SIMULATED" : "LIVE"}</span>
                    <span className={`badge ${c.status === "IN_PROGRESS" ? "live" : c.status === "COMPLETED" ? "muted" : "bad"}`}>{c.status}</span>
                  </div>
                  <div className="small mt-8">from {c.fromMasked} → {c.toNumber}</div>
                  <div className="tiny muted">{statusLabel(c.stage)} · {relativeTime(c.startedAt)}</div>
                </button>
              ))}
            </div>
          </section>
        </div>

        <section className="panel">
          <div className="panel-head">
            <h3>Call detail</h3>
            {detail && (
              <div className="row gap-8">
                <span className="badge muted">{statusLabel(detail.call.stage)}</span>
                {hasRole(me?.role, "OPERATOR") && detail.call.status === "IN_PROGRESS" && (
                  <button className="btn" onClick={() => void handoff()}>Take over call</button>
                )}
              </div>
            )}
          </div>
          <div className="p-16">
            {!detail && <EmptyState title="Select a call" hint="Choose a call on the left to see its transcript." />}
            {detail && (
              <div className="stack">
                <div className="row gap-12 small muted">
                  <span>Call <code>{detail.call.callSid}</code></span>
                  <span>{detail.call.endedAt ? `Ended ${relativeTime(detail.call.endedAt)}` : `Started ${relativeTime(detail.call.startedAt)}`}</span>
                  {detail.call.incidentId && <a className="ref" href={`/console/incidents/detail/?id=${detail.call.incidentId}`}>View incident</a>}
                </div>
                {detail.transcript.length === 0 && <EmptyState title="No transcript yet" hint="Transcript lines appear as the conversation is processed." />}
                <div className="transcript">
                  {detail.transcript.map((line) => (
                    <div key={line.id} className={`utterance ${line.speaker ?? "SYSTEM"} ${line.final ? "" : "partial"}`}>
                      <div className="who">{line.speaker ?? "SYSTEM"} {line.final ? "" : "· partial"}</div>
                      {line.text}
                    </div>
                  ))}
                </div>
                {detail.toolCalls.length > 0 && (
                  <>
                    <div className="divider" />
                    <span className="eyebrow">Agent tool calls</span>
                    <div className="row gap-8 wrap">
                      {detail.toolCalls.map((t) => (
                        <span key={t.id} className={`badge ${t.ok ? "ok" : "bad"}`}>{t.tool}{t.error ? `: ${t.error.slice(0, 60)}` : ""}</span>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
