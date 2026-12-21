"use client";

import { useCallback, useEffect, useState } from "react";
import { api, API_URL } from "../../lib/api";
import { hasRole } from "../../lib/domain";
import { useSession } from "../../lib/session";
import type { AssetDTO } from "../../lib/types";
import { EmptyState, SignalLoader } from "../../components/ui";
import { categoryIcon, IconPlus, IconSearch } from "../../components/icons";
import { PageHead } from "../../components/shell";

const CATEGORIES = ["WATER", "ELECTRICAL", "STREETLIGHTING", "ROADS_DRAINAGE", "COMMUNITY_FACILITY", "OTHER"];

export function AssetRegistry() {
  const { me } = useSession();
  const [assets, setAssets] = useState<AssetDTO[]>([]);
  const [q, setQ] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ code: "", name: "", category: "WATER", locationName: "", landmark: "", description: "" });

  const load = useCallback(async () => {
    try {
      const res = await api<{ assets: AssetDTO[] }>(`/api/assets?q=${encodeURIComponent(q)}`);
      setAssets(res.assets);
      setError(null);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    const t = setTimeout(() => void load(), 200);
    return () => clearTimeout(t);
  }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault();
    try {
      await api("/api/assets", { method: "POST", json: form });
      setCreating(false);
      setForm({ code: "", name: "", category: "WATER", locationName: "", landmark: "", description: "" });
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  async function archive(id: string) {
    try {
      await api(`/api/assets/${id}`, { method: "DELETE" });
      await load();
    } catch (err) {
      setError((err as Error).message);
    }
  }

  const canWrite = hasRole(me?.role, "OPERATOR");
  const canAdmin = hasRole(me?.role, "ADMIN");

  return (
    <div className="stack">
      <PageHead
        eyebrow="Infrastructure registry"
        title="Assets"
        description="Registered infrastructure across categories. Demo assets are fictional and clearly labelled."
        actions={
          canWrite ? (
            <button className="btn primary" onClick={() => setCreating((v) => !v)}><IconPlus size={14} /> Register asset</button>
          ) : undefined
        }
      />
      {error && <div className="notice bad" role="alert">{error}</div>}

      {creating && (
        <form className="panel p-16 stack" onSubmit={create}>
          <div className="grid cols-3">
            <label className="field"><span>Code</span><input className="input" required value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value })} placeholder="WP-001" /></label>
            <label className="field"><span>Name</span><input className="input" required value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></label>
            <label className="field">
              <span>Category</span>
              <select className="select" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
                {CATEGORIES.map((c) => <option key={c} value={c}>{c.replace(/_/g, " ")}</option>)}
              </select>
            </label>
            <label className="field"><span>Location</span><input className="input" required value={form.locationName} onChange={(e) => setForm({ ...form, locationName: e.target.value })} /></label>
            <label className="field"><span>Landmark</span><input className="input" value={form.landmark} onChange={(e) => setForm({ ...form, landmark: e.target.value })} /></label>
            <label className="field"><span>Description</span><input className="input" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} /></label>
          </div>
          <div className="row gap-8">
            <button className="btn primary" type="submit">Create asset</button>
            <button className="btn ghost" type="button" onClick={() => setCreating(false)}>Cancel</button>
          </div>
        </form>
      )}

      <div className="panel p-16 row gap-8">
        <span style={{ color: "var(--muted)", display: "inline-flex" }}><IconSearch size={16} /></span>
        <input className="input grow" style={{ minWidth: 200 }} placeholder="Search assets by name, code or location…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Search assets" />
        <a className="btn" href={`${API_URL}/api/assets/export`} target="_blank" rel="noreferrer">Export CSV</a>
      </div>

      {loading ? (
        <SignalLoader label="Loading registry" />
      ) : assets.length === 0 ? (
        <EmptyState title="No assets registered" hint="Register the first infrastructure asset, or run the demo seed." />
      ) : (
        <div className="grid cols-3">
          {assets.map((a) => {
            const Icon = categoryIcon(a.category);
            return (
              <article key={a.id} className="panel p-16 stack">
                <div className="row spread">
                  <div className="row gap-8">
                    <Icon size={18} />
                    <strong className="small">{a.name}</strong>
                  </div>
                  {a.isDemo && <span className="badge demo">DEMO</span>}
                </div>
                <div className="tiny muted mono">{a.code} · {a.category.replace(/_/g, " ")}</div>
                <div className="small">{a.locationName}{a.landmark ? ` · ${a.landmark}` : ""}</div>
                <div className="row gap-8">
                  <span className={`badge ${a.condition === "OPERATIONAL" ? "ok" : a.condition === "OUT_OF_SERVICE" ? "bad" : a.condition === "DEGRADED" ? "warn" : "muted"}`}>{a.condition}</span>
                  {typeof a.openIncidents === "number" && a.openIncidents > 0 && <span className="badge warn">{a.openIncidents} open incident(s)</span>}
                </div>
                <div className="row gap-8" style={{ marginTop: "auto", paddingTop: 4 }}>
                  <a className="btn ghost" href={`/console/incidents/?q=${encodeURIComponent(a.name)}`}>Incidents</a>
                  {canAdmin && (
                    <button className="btn danger" onClick={() => void archive(a.id)}>Archive</button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
