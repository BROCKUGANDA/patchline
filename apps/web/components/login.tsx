"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { BrandMark } from "./icons";
import { SignalLoader } from "./ui";

const DEMO = [
  { role: "Administrator", email: "admin@patchline.demo" },
  { role: "Reviewer", email: "reviewer@patchline.demo" },
  { role: "Field technician", email: "field@patchline.demo" },
];

export function Login() {
  const router = useRouter();
  const { me, loading } = useSession();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [tenantName, setTenantName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (me) router.replace("/console/");
  }, [me, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (mode === "login") {
        await api("/api/auth/login", { method: "POST", json: { email, password } });
      } else {
        await api("/api/auth/register", { method: "POST", json: { email, password, name, tenantName } });
      }
      window.location.href = "/console/";
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  if (loading) return <div className="center" style={{ minHeight: "100vh" }}><SignalLoader label="Checking session" /></div>;

  return (
    <div className="center" style={{ minHeight: "100vh", padding: 24 }}>
      <div className="grid" style={{ width: "min(960px, 100%)", gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))", gap: 24 }}>
        <div className="stack" style={{ alignContent: "center" }}>
          <Link href="/" className="row gap-8" style={{ alignItems: "center" }}>
            <BrandMark size={34} />
            <strong style={{ fontFamily: "var(--font-display)", letterSpacing: "0.14em", fontSize: 18 }}>PATCHLINE</strong>
          </Link>
          <h1 style={{ marginTop: 18 }}>Operations console</h1>
          <p className="muted">
            Sign in to review incidents, approve dispatches and verify field work. Demo mode includes a seeded
            water-point scenario. Real calls and simulated calls share the same pipeline.
          </p>
          <div className="panel p-16 stack">
            <span className="eyebrow">Seeded demo accounts</span>
            {DEMO.map((d) => (
              <button key={d.email} type="button" className="row spread" style={{ background: "none", border: "none", color: "inherit", cursor: "pointer", padding: 0, font: "inherit", textAlign: "left" }} onClick={() => { setMode("login"); setEmail(d.email); setPassword("patchline-demo"); }}>
                <span>{d.role}</span>
                <code className="muted">{d.email}</code>
              </button>
            ))}
            <span className="tiny muted">Password for all demo accounts: <code>patchline-demo</code></span>
          </div>
        </div>

        <form className="panel p-24 stack" onSubmit={submit} aria-label={mode === "login" ? "Sign in" : "Create organisation"}>
          <div className="row spread">
            <h2>{mode === "login" ? "Sign in" : "Create organisation"}</h2>
            <button type="button" className="btn ghost" onClick={() => setMode(mode === "login" ? "register" : "login")}>
              {mode === "login" ? "New organisation" : "Have an account?"}
            </button>
          </div>
          {mode === "register" && (
            <>
              <label className="field">
                <span>Your name</span>
                <input className="input" value={name} onChange={(e) => setName(e.target.value)} required autoComplete="name" />
              </label>
              <label className="field">
                <span>Organisation name</span>
                <input className="input" value={tenantName} onChange={(e) => setTenantName(e.target.value)} required />
              </label>
            </>
          )}
          <label className="field">
            <span>Email</span>
            <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
          </label>
          <label className="field">
            <span>Password</span>
            <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete={mode === "login" ? "current-password" : "new-password"} />
          </label>
          {error && <div className="badge bad" role="alert">{error}</div>}
          <button className="btn primary" type="submit" disabled={busy}>
            {busy ? "Working…" : mode === "login" ? "Sign in" : "Create organisation"}
          </button>
          <p className="tiny muted" style={{ margin: 0 }}>
            Sessions are httpOnly cookies with server-side expiry. No credentials are stored in the browser.
          </p>
        </form>
      </div>
    </div>
  );
}

export const DEMO_ACCOUNTS = DEMO;
