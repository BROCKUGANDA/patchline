"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { relativeTime, statusLabel, statusTone } from "../../lib/domain";
import type { IncidentSummary } from "../../lib/types";
import { EmptyState, SignalLoader } from "../../components/ui";
import { categoryIcon, IconSearch } from "../../components/icons";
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

  const hasFilters = Boolean(q || status || category || severity);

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

      <div className="panel p-16 stack gap-12" role="search">
        <div className="row gap-8 wrap">
          <div className="row gap-8 grow" style={{ minWidth: 220, position: "relative", flexWrap: "nowrap" }}>
            <span style={{ color: "var(--muted)", display: "inline-flex", flex: "none" }}>
              <IconSearch size={16} />
            </span>
            <input
              className="input"
              placeholder="Search reference, title or location…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Search incidents"
              style={{ paddingLeft: 0, border: "none", background: "transparent", boxShadow: "none", minHeight: 28 }}
            />
          </div>
          <select className="select" style={{ width: 180 }} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status filter">
            <option value="">All statuses</option>
            {STATUSES.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
          </select>
          <select className="select" style={{ width: 180 }} value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category filter">
            <option value="">All categories</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{c.replace(/_/g, " ")}</option>)}
          </select>
          <select className="select" style={{ width: 150 }} value={severity} onChange={(e) => setSeverity(e.target.value)} aria-label="Severity filter">
            <option value="">All severities</option>
            {["CRITICAL", "HIGH", "MEDIUM", "LOW"].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
          {hasFilters && (
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                setQ("");
                setStatus("");
                setCategory("");
                setSeverity("");
              }}
            >
              Clear filters
            </button>
          )}
        </div>
        <span className="tiny muted">
          {loading ? "Querying…" : `${incidents.length} incident${incidents.length === 1 ? "" : "s"}${hasFilters ? " matching filters" : " in this organisation"}`}
        </span>
      </div>

      {error && <div className="notice bad" role="alert">{error}</div>}
      {loading && incidents.length === 0 ? (
        <SignalLoader label="Querying incidents" />
      ) : incidents.length === 0 ? (
        <EmptyState
          title={hasFilters ? "No incidents match those filters" : "No incidents yet"}
          hint={hasFilters ? "Adjust the filters, or clear them to see everything." : "Place a call or run a simulated call to create the first report."}
        />
      ) : (
        <div className="panel" style={{ overflow: "hidden" }}>
          <div className="table-wrap">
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
                      <td className="nowrap">
                        <Link
                          className="ref"
                          href={`/console/incidents/detail/?id=${inc.id}`}
                          onClick={(e) => e.stopPropagation()}
                        >
                          {inc.reference}
                        </Link>
                      </td>
                      <td>
                        <div className="row gap-8" style={{ alignItems: "flex-start", flexWrap: "nowrap" }}>
                          <span style={{ flex: "none", marginTop: 2 }}><Icon size={15} /></span>
                          <span>
                            <span style={{ display: "block" }}>{inc.title}</span>
                            {inc.isDemo && <span className="badge demo" style={{ marginTop: 4 }}>DEMO</span>}
                          </span>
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
        </div>
      )}
    </div>
  );
}
