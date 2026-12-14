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

type LoginMode = "login" | "register" | "mfa" | "reset-request" | "reset-confirm";

export function Login() {
  const router = useRouter();
  const { me, loading } = useSession();
  const [mode, setMode] = useState<LoginMode>("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [tenantName, setTenantName] = useState("");
  const [mfaCode, setMfaCode] = useState("");
  const [challengeToken, setChallengeToken] = useState("");
  const [resetToken, setResetToken] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (me) router.replace("/console/");
  }, [me, router]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === "login") {
        const res = await api<{ mfaRequired?: boolean; challengeToken?: string }>("/api/auth/login", {
          method: "POST",
          json: { email, password },
        });
        if (res.mfaRequired && res.challengeToken) {
          setChallengeToken(res.challengeToken);
          setMode("mfa");
          setBusy(false);
          return;
        }
      } else if (mode === "register") {
        await api("/api/auth/register", { method: "POST", json: { email, password, name, tenantName } });
      } else if (mode === "mfa") {
        await api("/api/auth/mfa/verify", { method: "POST", json: { challengeToken, code: mfaCode } });
      } else if (mode === "reset-request") {
        const res = await api<{ demoResetToken?: string }>("/api/auth/password-reset/request", {
          method: "POST",
          json: { email },
        });
        setResetToken(res.demoResetToken ?? "");
        setNotice(
          res.demoResetToken
            ? "Demo mode: your reset token is pre-filled below. In production it would be sent out-of-band."
            : "If an account exists for that email, a reset link/token has been issued.",
        );
        setMode("reset-confirm");
        setBusy(false);
        return;
      } else if (mode === "reset-confirm") {
        await api("/api/auth/password-reset/confirm", { method: "POST", json: { token: resetToken, newPassword } });
        setNotice("Password updated. Sign in with your new password.");
        setMode("login");
        setPassword("");
        setNewPassword("");
        setBusy(false);
        return;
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

        <form
          className="panel p-24 stack"
          onSubmit={submit}
          aria-label={
            mode === "login"
              ? "Sign in"
              : mode === "register"
                ? "Create organisation"
                : mode === "mfa"
                  ? "Two-factor verification"
                  : "Reset password"
          }
        >
          <div className="row spread">
            <h2>
              {mode === "login"
                ? "Sign in"
                : mode === "register"
                  ? "Create organisation"
                  : mode === "mfa"
                    ? "Two-factor verification"
                    : "Reset password"}
            </h2>
            {(mode === "login" || mode === "register") && (
              <button type="button" className="btn ghost" onClick={() => setMode(mode === "login" ? "register" : "login")}>
                {mode === "login" ? "New organisation" : "Have an account?"}
              </button>
            )}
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
          {(mode === "login" || mode === "register" || mode === "reset-request") && (
            <>
              <label className="field">
                <span>Email</span>
                <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoComplete="email" />
              </label>
              {mode !== "reset-request" && (
                <label className="field">
                  <span>Password</span>
                  <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={8} autoComplete={mode === "login" ? "current-password" : "new-password"} />
                </label>
              )}
            </>
          )}
          {mode === "mfa" && (
            <label className="field">
              <span>Authenticator or backup code</span>
              <input
                className="input"
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                required
                autoComplete="one-time-code"
                inputMode="text"
                aria-describedby="mfa-hint"
              />
              <span className="tiny muted" id="mfa-hint">
                Enter the 6-digit code from your authenticator app, or a single-use backup code.
              </span>
            </label>
          )}
          {mode === "reset-confirm" && (
            <>
              <label className="field">
                <span>Reset token</span>
                <input className="input" value={resetToken} onChange={(e) => setResetToken(e.target.value)} required autoComplete="off" />
              </label>
              <label className="field">
                <span>New password</span>
                <input className="input" type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} required minLength={8} autoComplete="new-password" />
              </label>
            </>
          )}
          {notice && (
            <div className="badge" role="status" style={{ borderColor: "var(--teal, #58d8ca)", color: "var(--teal, #58d8ca)" }}>
              {notice}
            </div>
          )}
          {error && (
            <div className="badge bad" role="alert">
              {error}
            </div>
          )}
          <button className="btn primary" type="submit" disabled={busy}>
            {busy
              ? "Working…"
              : mode === "login"
                ? "Sign in"
                : mode === "register"
                  ? "Create organisation"
                  : mode === "mfa"
                    ? "Verify"
                    : mode === "reset-request"
                      ? "Request reset token"
                      : "Set new password"}
          </button>
          {(mode === "login" || mode === "mfa" || mode === "reset-request" || mode === "reset-confirm") && (
            <button
              type="button"
              className="btn ghost"
              onClick={() => {
                setError(null);
                setNotice(null);
                setMode(mode === "login" ? "reset-request" : "login");
              }}
            >
              {mode === "login" ? "Forgot password?" : "Back to sign in"}
            </button>
          )}
          <p className="tiny muted" style={{ margin: 0 }}>
            Sessions are httpOnly cookies with server-side expiry. No credentials are stored in the browser.
          </p>
        </form>
      </div>
    </div>
  );
}

export const DEMO_ACCOUNTS = DEMO;
