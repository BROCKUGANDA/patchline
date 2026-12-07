"use client";

import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { formatHours } from "../../lib/domain";
import type { AnalyticsData } from "../../lib/types";
import { SignalLoader } from "../../components/ui";
import { PageHead } from "../../components/shell";

export function Analytics() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<AnalyticsData>("/api/analytics")
      .then(setData)
      .catch((err: Error) => setError(err.message));
  }, []);

  if (error) return <div className="badge bad">{error}</div>;
  if (!data) return <SignalLoader label="Computing operational analytics" />;

  const maxVolume = Math.max(1, ...data.incidentVolume.map((v) => v.count));
  const maxCategory = Math.max(1, ...data.byCategory.map((c) => c.count));
  const pct = (v: number | null) => (v == null ? "Not enough data" : `${(v * 100).toFixed(1)}%`);

  return (
    <div className="stack">
      <PageHead
        eyebrow="Intelligence"
        title="Analytics"
        description="Operational metrics computed from persisted records. Nothing is estimated or invented; sparse data is labelled as insufficient."
        actions={<span className="badge info">{data.dataQuality.demoRecords} demo records · {data.dataQuality.realRecords} real records</span>}
      />

      <div className="grid cols-4">
        <div className="panel metric teal"><span className="label">Verified resolution rate</span><span className="value">{data.verifiedResolutionRate == null ? "—" : `${Math.round(data.verifiedResolutionRate * 100)}%`}</span><span className="hint">Verified or closed ÷ all incidents</span></div>
        <div className="panel metric amber"><span className="label">Reopened rate</span><span className="value">{data.reopenedRate == null ? "—" : `${Math.round(data.reopenedRate * 100)}%`}</span><span className="hint">Reopened events ÷ incidents</span></div>
        <div className="panel metric"><span className="label">Duplicate reports linked</span><span className="value">{data.duplicateReduction.linkedReports}</span><span className="hint">{data.duplicateReduction.totalReports} reports → {data.duplicateReduction.separateIncidents} incidents</span></div>
        <div className="panel metric"><span className="label">SMS delivered / failed</span><span className="value">{data.smsDelivery.delivered}<span className="muted" style={{ fontSize: 18 }}> / {data.smsDelivery.failed}</span></span><span className="hint">{data.smsDelivery.pending} pending</span></div>
      </div>

      <div className="grid cols-2" style={{ alignItems: "start" }}>
        <section className="panel">
          <div className="panel-head"><h3>Incident volume (30 days)</h3></div>
          <div className="p-16">
            {data.incidentVolume.length === 0 ? (
              <div className="empty">No incidents recorded in the last 30 days.</div>
            ) : (
              <div className="row" style={{ alignItems: "flex-end", gap: 6, height: 160 }} aria-label="Incident volume bar chart">
                {data.incidentVolume.map((v) => (
                  <div key={v.date} title={`${v.date}: ${v.count}`} style={{ flex: 1, display: "grid", gap: 4, justifyItems: "center" }}>
                    <div style={{ width: "100%", height: `${(v.count / maxVolume) * 130}px`, minHeight: 4, background: "linear-gradient(180deg, var(--signal-lime), rgba(199,243,107,0.3))", borderRadius: "3px 3px 0 0" }} />
                    <span className="tiny muted" style={{ writingMode: "vertical-rl", fontSize: 9 }}>{v.date.slice(5)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head"><h3>By category</h3></div>
          <div className="p-16 stack gap-8">
            {data.byCategory.length === 0 && <div className="empty">No incidents yet.</div>}
            {data.byCategory.map((c) => (
              <div key={c.category} className="stack gap-4">
                <div className="row spread small"><span>{c.category.replace(/_/g, " ")}</span><span className="mono">{c.count}</span></div>
                <div style={{ height: 6, background: "var(--surface-2)", borderRadius: 3 }}><div style={{ width: `${(c.count / maxCategory) * 100}%`, height: "100%", background: "var(--electric-teal)", borderRadius: 3 }} /></div>
              </div>
            ))}
          </div>
        </section>
      </div>

      <div className="grid cols-3">
        <section className="panel">
          <div className="panel-head"><h3>Response timing</h3></div>
          <div className="p-16 stack gap-8">
            <Row label="Report → review" value={formatHours(data.timing.reportToReviewHours)} />
            <Row label="Review → assignment" value={formatHours(data.timing.reviewToAssignmentHours)} />
            <Row label="Assignment → completion" value={formatHours(data.timing.assignmentToCompletionHours)} />
          </div>
        </section>
        <section className="panel">
          <div className="panel-head"><h3>Team workload</h3></div>
          <div className="p-16 stack gap-8">
            {data.teamWorkload.length === 0 && <span className="small muted">No teams.</span>}
            {data.teamWorkload.map((t) => (
              <div key={t.team} className="row spread small"><span>{t.team}</span><span className="mono">{t.active} active · {t.completed} done</span></div>
            ))}
          </div>
        </section>
        <section className="panel">
          <div className="panel-head"><h3>Recurring assets</h3></div>
          <div className="p-16 stack gap-8">
            {data.recurringAssets.length === 0 && <span className="small muted">No incidents tied to assets.</span>}
            {data.recurringAssets.map((a) => (
              <div key={a.asset} className="row spread small"><span>{a.asset}</span><span className="mono">{a.incidents}</span></div>
            ))}
          </div>
        </section>
      </div>

      {data.dataQuality.insufficient.length > 0 && (
        <section className="panel p-16">
          <div className="eyebrow mb-8">Insufficient data</div>
          <ul className="small muted" style={{ margin: 0, paddingLeft: 18 }}>
            {data.dataQuality.insufficient.map((s) => <li key={s}>{s}</li>)}
          </ul>
        </section>
      )}
      <p className="tiny muted">Sample analytics: demo records come from the seeded scenario. Feed real calls in to see real figures.</p>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="row spread small"><span className="muted">{label}</span><span className="mono">{value}</span></div>
  );
}
