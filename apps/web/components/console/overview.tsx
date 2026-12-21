"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../../lib/api";
import { useEventStream } from "../../lib/session";
import { relativeTime, statusLabel, statusTone } from "../../lib/domain";
import type { OverviewData } from "../../lib/types";
import { AnimatedCounter, SignalLoader } from "../../components/ui";
import { RepairLoom } from "../../components/loom";
import { categoryIcon } from "../../components/icons";
import { PageHead } from "../../components/shell";

export function Overview() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    try {
      setData(await api<OverviewData>("/api/overview"));
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const { connected, reconnecting } = useEventStream(() => {
    if (pending.current) clearTimeout(pending.current);
    pending.current = setTimeout(() => void load(), 400);
  });

  if (error) {
    return (
      <div className="stack">
        <PageHead eyebrow="Operations" title="Command centre" description="Live operational picture across reports, incidents, dispatch and verification." />
        <div className="notice bad" role="alert">
          <span>Could not load the operations overview: {error}</span>
          <button type="button" className="btn sm" onClick={() => void load()}>Retry</button>
        </div>
      </div>
    );
  }
  if (!data) return <SignalLoader label="Assembling operations picture" />;

  const m = data.metrics;
  return (
    <div className="stack">
      <PageHead
        eyebrow="Operations"
        title="Command centre"
        description="Live operational picture across reports, incidents, dispatch and verification."
        actions={
          <>
            <span className={`badge ${connected ? "live" : reconnecting ? "warn" : "muted"}`}>
              {connected ? "Live stream" : reconnecting ? "Reconnecting" : "Offline"}
            </span>
            <Link className="btn" href="/console/incidents/">
              All incidents
            </Link>
          </>
        }
      />

      <div className="grid cols-4">
        <Metric label="Active incidents" value={m.activeIncidents} tone="accent" hint="Open across all stages" />
        <Metric label="Awaiting review" value={m.awaitingReview} tone="amber" hint="Need an operator decision" />
        <Metric label="Awaiting assignment" value={m.awaitingAssignment} tone="teal" hint="Approved, no team yet" />
        <Metric label="Ongoing work" value={m.ongoingWork} tone="teal" hint="Assigned or in progress" />
        <Metric label="Verified resolutions" value={m.verifiedResolutions} tone="teal" hint="Evidence + reviewer confirmed" />
        <Metric label="Calls (24h)" value={m.callsToday} hint="Voice sessions received" />
        <Metric label="Reports (24h)" value={m.reportsToday} hint="Individual community reports" />
        <Metric label="Linked reports" value={m.linkedReports} tone="accent" hint="Duplicates merged into incidents" />
      </div>

      <RepairLoom graph={data.loom} />

      <div className="grid cols-2" style={{ alignItems: "start" }}>
        <section className="panel">
          <div className="panel-head">
            <h3>Priority incidents</h3>
            <span className="small muted">Severity then recency</span>
          </div>
          <div className="p-16 stack">
            <form
              onSubmit={(e) => { e.preventDefault(); window.location.href = `/console/incidents/?q=${encodeURIComponent(search)}`; }}
              className="row gap-8"
              role="search"
              aria-label="Quick incident search"
            >
              <input className="input grow" placeholder="Search reference, title or location" aria-label="Quick search" value={search} onChange={(e) => setSearch(e.target.value)} />
              <button className="btn" type="submit">Search</button>
            </form>
            <div className="stack gap-8">
              {data.priorityIncidents.length === 0 && <div className="empty">No active incidents. New reports appear here instantly.</div>}
              {data.priorityIncidents.map((inc) => {
                const Icon = categoryIcon(inc.category);
                return (
                  <Link
                    key={inc.id}
                    href={`/console/incidents/detail/?id=${inc.id}`}
                    className="panel p-16 row spread"
                    style={{ background: "var(--surface)", padding: "12px 14px", gap: 10, flexWrap: "nowrap" }}
                  >
                    <span className="row gap-12" style={{ minWidth: 0 }}>
                      <Icon size={20} />
                      <span style={{ minWidth: 0, display: "block" }}>
                        <span className="row gap-8">
                          <span className="ref">{inc.reference}</span>
                          <span className={`severity ${inc.severity}`}>{inc.severity}</span>
                          {inc.isDemo && <span className="badge demo">DEMO</span>}
                        </span>
                        <span className="small" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", marginTop: 3 }}>{inc.title}</span>
                        <span className="tiny muted" style={{ display: "block", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {inc.locationText} · {inc.reportCount} report{inc.reportCount === 1 ? "" : "s"} · {relativeTime(inc.updatedAt)}
                        </span>
                      </span>
                    </span>
                    <span className={`badge ${statusTone(inc.status)}`} style={{ flex: "none" }}>{statusLabel(inc.status)}</span>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <h3>Live activity stream</h3>
            <span className={`status-dot ${connected ? "live" : "muted"}`} aria-label={connected ? "live" : "offline"} />
          </div>
          <div className="p-16" style={{ maxHeight: 430, overflowY: "auto" }}>
            {data.recentActivity.length === 0 && <div className="empty">No activity recorded yet.</div>}
            <ol className="timeline" aria-live="polite">
              {data.recentActivity.map((e) => (
                <li key={e.id} className="timeline-item">
                  <span className="node" />
                  <div className="body">
                    <strong>{e.action.replace(/_/g, " ").toLowerCase()}</strong>
                    <small className="mono">
                      {e.actorName} · {relativeTime(e.createdAt)}
                      {e.toStatus ? ` · → ${statusLabel(e.toStatus)}` : ""}
                    </small>
                    {e.detail && <p>{e.detail}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </div>
        </section>
      </div>
    </div>
  );
}

function Metric({ label, value, hint, tone }: { label: string; value: number; hint: string; tone?: "accent" | "teal" | "amber" | "coral" }) {
  return (
    <div className={`panel metric ${tone ?? ""}`}>
      <span className="label">{label}</span>
      <span className="value"><AnimatedCounter value={value} /></span>
      <span className="hint">{hint}</span>
    </div>
  );
}
