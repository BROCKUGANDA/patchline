"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { relativeTime, statusLabel, statusTone } from "../../lib/domain";
import type { IncidentSummary } from "../../lib/types";
import { EmptyState, SignalLoader } from "../../components/ui";
import { categoryIcon } from "../../components/icons";
import { PageHead } from "../../components/shell";

const STATUSES = ["NEW", "TRIAGING", "AWAITING_REVIEW", "APPROVED", "ASSIGNED", "IN_PROGRESS", "AWAITING_VERIFICATION", "VERIFIED_RESOLVED", "CLOSED", "REOPENED", "REJECTED", "DUPLICATE_LINKED"];
const CATEGORIES = ["WATER", "ELECTRICAL", "STREETLIGHTING", "ROADS_DRAINAGE", "COMMUNITY_FACILITY", "OTHER"];

export function IncidentList() {
  const params = useSearchParams();
  const [q, setQ] = useState(params?.get("q") ?? "");
  const [status, setStatus] = useState(params?.get("status") ?? "");
  const [category, setCategory] = useState(params?.get("category") ?? "");
  const [severity, setSeverity] = useState("");
  const [incidents, setIncidents] = useState<IncidentSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    const qs = new URLSearchParams();
    if (q) qs.set("q", q);
    if (status) qs.set("status", status);
    if (category) qs.set("category", category);
    if (severity) qs.set("severity", severity);
    qs.set("limit", "50");
    try {
      const res = await api<{ incidents: IncidentSummary[] }>(`/api/incidents?${qs.toString()}`);
      setIncidents(res.incidents);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [q, status, category, severity]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 200);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="stack">
      <PageHead
        eyebrow="Incident intelligence"
        title="Incidents"
        description="Every incident keeps its individual reports, correlation reasoning and full audit timeline."
        actions={
          <Link className="btn primary" href="/console/calls/">
            New report from call
          </Link>
        }
      />
      <div className="panel p-16 row gap-8" role="search">
        <input className="input grow" placeholder="Search reference, title or location…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search incidents" />
        <select className="select" style={{ width: 190 }} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status filter">
          <option value="">All statuses</option>
          {STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
        </select>
        <select className="select" style={{ width: 190 }} value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category filter">
          <option value="">All categories</option>
          {CATEGORIES.map((c) => <option key={c} value={c}>{c.replace(/_/g, " ")}</option>)}
        </select>
        <select className="select" style={{ width: 150 }} value={severity} onChange={(e) => setSeverity(e.target.value)} aria-label="Severity filter">
          <option value="">All severities</option>
          {["CRITICAL", "HIGH", "MEDIUM", "LOW"].map((s) => <option key={s} value={s}>{s}</option>)}
        </select>
      </div>

      {error && <div className="badge bad">{error}</div>}
      {loading && incidents.length === 0 ? (
        <SignalLoader label="Querying incidents" />
      ) : incidents.length === 0 ? (
        <EmptyState title="No incidents match" hint="Adjust filters, or place a call to create the first report." />
      ) : (
        <div className="panel" style={{ overflow: "hidden" }}>
          <table className="table">
            <thead>
              <tr>
                <th>Reference</th>
                <th>Incident</th>
                <th>Location</th>
                <th>Reports</th>
                <th>Severity</th>
                <th>Status</th>
                <th>Updated</th>
              </tr>
            </thead>
            <tbody>
              {incidents.map((inc) => {
                const Icon = categoryIcon(inc.category);
                return (
                  <tr key={inc.id} className="clickable" onClick={() => { window.location.href = `/console/incidents/detail/?id=${inc.id}`; }}>
                    <td className="nowrap"><span className="ref">{inc.reference}</span></td>
                    <td>
                      <div className="row gap-8">
                        <Icon size={15} />
                        <span>{inc.title}</span>
                        {inc.isDemo && <span className="badge demo">DEMO</span>}
                      </div>
                    </td>
                    <td className="muted">{inc.locationText}</td>
                    <td className="mono">{inc.reportCount}</td>
                    <td><span className={`severity ${inc.severity}`}>{inc.severity}</span></td>
                    <td><span className={`badge ${statusTone(inc.status)}`}>{statusLabel(inc.status)}</span></td>
                    <td className="muted nowrap">{relativeTime(inc.updatedAt)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
