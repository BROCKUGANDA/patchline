"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "../../lib/api";
import { hasRole, relativeTime, statusLabel } from "../../lib/domain";
import { useEventStream, useSession } from "../../lib/session";
import type { AssignmentRowDTO, ProposalDTO, TeamDTO } from "../../lib/types";
import { EmptyState, haptic, SignalLoader } from "../../components/ui";
import { PageHead } from "../../components/shell";
import { IconTeam } from "../../components/icons";

export function DispatchCentre() {
  const { me } = useSession();
  const [proposals, setProposals] = useState<ProposalDTO[]>([]);
  const [assignments, setAssignments] = useState<AssignmentRowDTO[]>([]);
  const [teams, setTeams] = useState<TeamDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [p, a, t] = await Promise.all([
        api<{ proposals: ProposalDTO[] }>("/api/dispatch/proposals"),
        api<{ assignments: AssignmentRowDTO[] }>("/api/dispatch/assignments"),
        api<{ teams: TeamDTO[] }>("/api/teams"),
      ]);
      setProposals(p.proposals);
      setAssignments(a.assignments);
      setTeams(t.teams);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEventStream(() => void load());

  async function decide(id: string, decision: "APPROVE" | "REJECT") {
    setBusyId(id);
    try {
      await api(`/api/dispatch/proposals/${id}/${decision.toLowerCase()}`, {
        method: "POST",
        json: decision === "REJECT" ? { reason: "Rejected from dispatch centre" } : {},
      });
      haptic(decision === "APPROVE" ? [10, 30, 10] : 16);
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusyId(null);
    }
  }

  const canApprove = hasRole(me?.role, "OPERATOR");
  return (
    <div className="stack">
      <PageHead
        eyebrow="Human operations"
        title="Dispatch centre"
        description="AI proposes, people approve. A work order is only created after an authorised operator approves the assignment."
        actions={<span className="badge info">{proposals.filter((p) => p.status === "PROPOSED").length} awaiting decision</span>}
      />
      {error && <div className="badge bad" role="alert">{error}</div>}

      <section className="panel">
        <div className="panel-head"><h3>Dispatch proposals</h3><span className="small muted">Concurrency-safe approval</span></div>
        <div className="p-16 stack">
          {loading && <SignalLoader label="Loading proposals" />}
          {!loading && proposals.length === 0 && <EmptyState title="No proposals" hint="Proposals are created by operators or the voice agent after an incident is reviewed." />}
          {proposals.map((p) => {
            const reasons = Array.isArray(p.rationale.reasons) ? (p.rationale.reasons as string[]) : [];
            const score = typeof p.rationale.score === "number" ? p.rationale.score : null;
            return (
              <div key={p.id} className="panel p-16 stack" style={{ background: "var(--surface)" }}>
                <div className="row spread">
                  <div className="row gap-8">
                    <a className="ref" href={`/console/incidents/detail/?id=${p.incidentId}`}>{p.reference}</a>
                    <span className={`severity ${p.severity}`}>{p.severity}</span>
                    <span className={`badge ${p.status === "PROPOSED" ? "warn" : p.status === "APPROVED" ? "ok" : "muted"}`}>{p.status}</span>
                  </div>
                  <span className="tiny muted">{relativeTime(p.createdAt)}</span>
                </div>
                <div className="small">{p.title}</div>
                <div className="row gap-8 small">
                  <IconTeam size={14} /> Proposed team: <strong>{p.teamName}</strong>
                  {score != null && <span className="badge muted">match score {score}</span>}
                  <span className="tiny muted">by {p.proposedBy}</span>
                </div>
                {reasons.length > 0 && (
                  <ul className="tiny muted" style={{ margin: 0, paddingLeft: 18 }}>{reasons.map((r) => <li key={r}>{r}</li>)}</ul>
                )}
                {p.notes && <div className="small muted">Notes: {p.notes}</div>}
                {p.status === "PROPOSED" && (
                  <div className="row gap-8">
                    <button className="btn primary" disabled={!canApprove || busyId === p.id} onClick={() => void decide(p.id, "APPROVE")}>
                      {busyId === p.id ? "Approving…" : "Approve assignment"}
                    </button>
                    <button className="btn danger" disabled={!canApprove || busyId === p.id} onClick={() => void decide(p.id, "REJECT")}>Reject</button>
                    {!canApprove && <span className="tiny muted">Requires operator role</span>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      <div className="grid cols-2" style={{ alignItems: "start" }}>
        <section className="panel">
          <div className="panel-head"><h3>Response teams</h3></div>
          <div className="p-16 stack gap-8">
            {teams.map((t) => (
              <div key={t.id} className="row spread panel p-16" style={{ background: "var(--surface)" }}>
                <div>
                  <strong className="small">{t.name}</strong>
                  <div className="tiny muted">{t.specialisations.map((s) => s.replace(/_/g, " ").toLowerCase()).join(", ")} · {t.coverageArea || "no coverage set"}</div>
                </div>
                <div className="row gap-8">
                  <span className={`badge ${t.status === "AVAILABLE" ? "ok" : "warn"}`}>{t.status}</span>
                  <span className="badge muted">{t.activeAssignments} active</span>
                </div>
              </div>
            ))}
          </div>
        </section>
        <section className="panel">
          <div className="panel-head"><h3>Active assignments</h3></div>
          <div className="p-16 stack gap-8">
            {assignments.length === 0 && <EmptyState title="No assignments" hint="Approved dispatches appear here with their work-order reference." />}
            {assignments.map((a) => (
              <div key={a.id} className="panel p-16 stack gap-4" style={{ background: "var(--surface)" }}>
                <div className="row spread">
                  <span className="ref">{a.reference}</span>
                  <span className="badge ok">{statusLabel(a.status)}</span>
                </div>
                <div className="small">{a.teamName} · approved by {a.approvedBy ?? "—"}</div>
                <div className="tiny muted">
                  {a.externalRef ? `Work order ${a.externalRef}` : "No external work order"}
                  {a.externalAdapter?.includes("demo") && <span className="badge demo" style={{ marginLeft: 6 }}>SIMULATED EXTERNAL</span>}
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
