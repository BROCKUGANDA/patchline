"use client";

import { useEffect, useState } from "react";
import { api } from "../../lib/api";
import { formatHours } from "../../lib/domain";
import type { AnalyticsData } from "../../lib/types";
import { EmptyState, SignalLoader } from "../../components/ui";
import { PageHead } from "../../components/shell";

export function Analytics() {
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<AnalyticsData>("/api/analytics")
      .then(setData)
      .catch((err: Error) => setError(err.message));
  }, []);

  if (error) return <div className="notice bad" role="alert">{error}</div>;
  if (!data) return <SignalLoader label="Computing operational analytics" />;

  const maxVolume = Math.max(1, ...data.incidentVolume.map((v) => v.count));
  const maxCategory = Math.max(1, ...data.byCategory.map((c) => c.count));
  const labelEvery = Math.max(1, Math.ceil(data.incidentVolume.length / 8));
  const windowTotal = data.incidentVolume.reduce((n, v) => n + v.count, 0);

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
        <div className="panel metric accent"><span className="label">Duplicate reports linked</span><span className="value">{data.duplicateReduction.linkedReports}</span><span className="hint">{data.duplicateReduction.totalReports} reports → {data.duplicateReduction.separateIncidents} incidents</span></div>
        <div className="panel metric"><span className="label">SMS delivered / failed</span><span className="value">{data.smsDelivery.delivered}<span className="muted" style={{ fontSize: 18 }}> / {data.smsDelivery.failed}</span></span><span className="hint">{data.smsDelivery.pending} pending</span></div>
      </div>

      <div className="grid cols-2" style={{ alignItems: "start" }}>
        <section className="panel">
          <div className="panel-head">
            <h3>Incident volume (30 days)</h3>
            <span className="tiny muted">Peak {maxVolume}/day</span>
          </div>
          <div className="p-16">
            {data.incidentVolume.length === 0 ? (
              <EmptyState title="No incidents in the last 30 days" hint="Volume appears as calls create reports." />
            ) : (
              <div
                className="chart"
                role="img"
                aria-label={`Incident volume over ${data.incidentVolume.length} days, peak ${maxVolume} per day, ${windowTotal} total`}
              >
                {data.incidentVolume.map((v, idx) => (
                  <div key={v.date} className="chart-bar" title={`${v.date}: ${v.count} incident${v.count === 1 ? "" : "s"}`}>
                    <div className="fill" style={{ height: `${Math.max(4, (v.count / maxVolume) * 140)}px` }} />
                    <span className="date">
                      {idx % labelEvery === 0 || idx === data.incidentVolume.length - 1 ? v.date.slice(5) : ""}
                    </span>
                  </div>
                ))}
              </div>
            )}
            {data.incidentVolume.length > 0 && (
              <div className="row spread tiny muted mt-8">
                <span>Window total: {windowTotal}</span>
                <span>Dates in YYYY-MM-DD</span>
              </div>
            )}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head"><h3>By category</h3></div>
          <div className="p-16 stack gap-12">
            {data.byCategory.length === 0 && <EmptyState title="No incidents yet" hint="Categories appear once reports are classified." />}
            {data.byCategory.map((c) => (
              <div key={c.category} className="stack gap-4">
                <div className="row spread small"><span>{c.category.replace(/_/g, " ")}</span><span className="mono">{c.count}</span></div>
                <div style={{ height: 7, background: "var(--surface-2)", borderRadius: 99, overflow: "hidden" }}>
                  <div
                    style={{
                      width: `${Math.max(4, (c.count / maxCategory) * 100)}%`,
                      height: "100%",
                      background: "linear-gradient(90deg, rgba(88,216,202,0.55), var(--electric-teal))",
                      borderRadius: 99,
                    }}
                  />
                </div>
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
