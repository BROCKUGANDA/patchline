"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { hasRole, relativeTime, statusLabel } from "../../lib/domain";
import type { CallDetail, CallRowDTO } from "../../lib/types";
import { EmptyState, SignalLoader } from "../../components/ui";
import { IconPhone, IconRefresh } from "../../components/icons";
import { PageHead } from "../../components/shell";
import { useEventStream, useSession } from "../../lib/session";

const STATUS_TONE: Record<string, string> = {
  IN_PROGRESS: "live",
  RINGING: "warn",
  COMPLETED: "ok",
  FAILED: "bad",
  BUSY: "bad",
  NO_ANSWER: "warn",
  CANCELED: "muted",
};

export function CallCentre() {
  const { me } = useSession();
  const [calls, setCalls] = useState<CallRowDTO[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<CallDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [simText, setSimText] = useState(
    "There is no water coming from the pump at the North Gate community hall\nYes, please file it",
  );
  const [simPhone, setSimPhone] = useState("+15550100009");
  const [simBusy, setSimBusy] = useState(false);
  const [simResult, setSimResult] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const loadCalls = useCallback(async () => {
    try {
      const res = await api<{ calls: CallRowDTO[] }>("/api/calls");
      setCalls(res.calls);
      setSelected((cur) => cur ?? res.calls[0]?.id ?? null);
      setError(null);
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

  const { connected } = useEventStream(() => {
    void loadCalls();
    if (selected) void loadDetail(selected);
  });

  async function refresh() {
    setRefreshing(true);
    await loadCalls();
    if (selected) await loadDetail(selected);
    setRefreshing(false);
  }

  async function simulate() {
    setSimBusy(true);
    setSimResult(null);
    setError(null);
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

  const selectedCall = detail?.call ?? calls.find((c) => c.id === selected) ?? null;

  return (
    <div className="stack">
      <PageHead
        eyebrow="Voice operations"
        title="Call centre"
        description="Live call sessions, transcripts and agent tool activity. Transcripts are redacted for phone numbers before storage."
        actions={
          <>
            <span className={`badge ${connected ? "live" : "muted"}`}>
              <IconPhone size={12} /> Twilio Conversation Relay
            </span>
            <button type="button" className="btn sm" onClick={() => void refresh()} disabled={refreshing}>
              <IconRefresh size={13} /> {refreshing ? "Refreshing…" : "Refresh"}
            </button>
          </>
        }
      />
      {error && <div className="notice bad" role="alert">{error}</div>}

      <div className="calls-layout">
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
                <label className="field">
                  <span>Caller turns (one utterance per line)</span>
                  <textarea
                    className="textarea"
                    rows={3}
                    value={simText}
                    onChange={(e) => setSimText(e.target.value)}
                    aria-label="Caller utterance"
                  />
                </label>
                <label className="field">
                  <span>Caller phone (E.164)</span>
                  <input
                    className="input"
                    value={simPhone}
                    onChange={(e) => setSimPhone(e.target.value)}
                    aria-label="Caller phone"
                    placeholder="+15550100009"
                  />
                </label>
                <button className="btn primary" disabled={simBusy || simText.trim().length < 3} onClick={() => void simulate()}>
                  {simBusy ? "Running call…" : "Run simulated call"}
                </button>
                {simResult && (
                  <div className="result-box" role="status">
                    <strong>Agent:</strong> {simResult}
                  </div>
                )}
              </div>
            </section>
          )}

          <section className="panel">
            <div className="panel-head">
              <h3>Recent calls</h3>
              <span className="badge muted">{calls.length}</span>
            </div>
            <div className="call-list">
              {loading && <SignalLoader label="Loading calls" />}
              {!loading && calls.length === 0 && (
                <EmptyState title="No calls yet" hint="Dial the Twilio number, or run a simulated call." />
              )}
              {calls.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setSelected(c.id)}
                  className="call-item"
                  aria-pressed={selected === c.id}
                >
                  <span className="call-top">
                    <span className={`badge ${c.callSid.startsWith("SIM-") ? "demo" : "info"}`}>
                      {c.callSid.startsWith("SIM-") ? "SIMULATED" : "LIVE"}
                    </span>
                    <span className={`badge ${STATUS_TONE[c.status] ?? "muted"}`}>{c.status.replace(/_/g, " ")}</span>
                  </span>
                  <span className="small">
                    from {c.fromMasked} → {c.toNumber}
                  </span>
                  <span className="tiny muted">
                    {statusLabel(c.stage)} · {relativeTime(c.startedAt)}
                    {c.endedAt ? ` → ${relativeTime(c.endedAt)}` : ""}
                  </span>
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
                <span className={`badge ${STATUS_TONE[detail.call.status] ?? "muted"}`}>{detail.call.status.replace(/_/g, " ")}</span>
                {hasRole(me?.role, "OPERATOR") && detail.call.status === "IN_PROGRESS" && (
                  <button className="btn" onClick={() => void handoff()}>Take over call</button>
                )}
              </div>
            )}
          </div>
          <div className="p-16">
            {!detail && (
              <EmptyState
                title="Select a call"
                hint="Choose a call on the left to see its transcript and agent tool calls."
              />
            )}
            {detail && (
              <div className="stack">
                <div className="call-meta">
                  <span>Call <code>{detail.call.callSid}</code></span>
                  <span>{detail.call.endedAt ? `Ended ${relativeTime(detail.call.endedAt)}` : `Started ${relativeTime(detail.call.startedAt)}`}</span>
                  <span>{statusLabel(detail.call.stage)}</span>
                  {detail.call.incidentId && (
                    <a className="ref" href={`/console/incidents/detail/?id=${detail.call.incidentId}`}>View incident →</a>
                  )}
                </div>
                {detail.transcript.length === 0 && (
                  <EmptyState title="No transcript yet" hint="Transcript lines appear as the conversation is processed." />
                )}
                <div className="transcript" aria-label="Call transcript">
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
                        <span key={t.id} className={`badge ${t.ok ? "ok" : "bad"}`} title={t.error ?? t.tool}>
                          {t.tool}
                          {t.error ? `: ${t.error.slice(0, 60)}` : ""}
                        </span>
                      ))}
                    </div>
                  </>
                )}
              </div>
            )}
            {!detail && selectedCall && (
              <span className="sr-only">Loading details for {selectedCall.callSid}</span>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
