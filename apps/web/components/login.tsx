"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "../lib/api";
import { useSession } from "../lib/session";
import { BrandMark, IconVerify } from "./icons";
import { SignalLoader } from "./ui";

const DEMO = [
  { role: "Administrator", email: "admin@patchline.demo", note: "Full access · phone numbers, people, demo reset" },
  { role: "Reviewer", email: "reviewer@patchline.demo", note: "Verifies repairs and approves dispatches" },
  { role: "Field technician", email: "field@patchline.demo", note: "Submits evidence from the field" },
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

  if (loading) {
    return (
      <div className="center" style={{ minHeight: "100vh" }}>
        <SignalLoader label="Checking session" />
      </div>
    );
  }

  const heading =
    mode === "login"
      ? "Sign in"
      : mode === "register"
        ? "Create organisation"
        : mode === "mfa"
          ? "Two-factor verification"
          : "Reset password";

  return (
    <div className="auth-wrap">
      <div className="auth-grid">
        <div className="auth-aside">
          <Link href="/" className="brand-lockup" aria-label="PATCHLINE home">
            <BrandMark size={34} />
            <strong>PATCHLINE</strong>
          </Link>
          <span className="eyebrow">Operations console</span>
          <h1>Sign in to review, approve and verify.</h1>
          <p>
            Review incidents, approve dispatches and verify field work. Demo mode includes a seeded water-point
            scenario. Real calls and simulated calls share the same pipeline.
          </p>
          <div className="auth-demo">
            <span className="eyebrow plain">Seeded demo accounts · click to fill</span>
            {DEMO.map((d) => (
              <button
                key={d.email}
                type="button"
                className="demo-account"
                onClick={() => {
                  setMode("login");
                  setEmail(d.email);
                  setPassword("patchline-demo");
                  setError(null);
                }}
              >
                <span>
                  <span className="role">{d.role}</span>
                  <span className="tiny muted" style={{ display: "block" }}>{d.note}</span>
                </span>
                <code>{d.email}</code>
              </button>
            ))}
            <span className="tiny muted">
              Password for all demo accounts: <code>patchline-demo</code>
            </span>
          </div>
        </div>

        <form className="panel auth-card" onSubmit={submit} aria-label={heading}>
          {(mode === "login" || mode === "register") && (
            <div className="auth-tabs" role="tablist" aria-label="Account mode">
              <button
                type="button"
                role="tab"
                aria-selected={mode === "login"}
                className={mode === "login" ? "active" : ""}
                onClick={() => { setMode("login"); setError(null); setNotice(null); }}
              >
                Sign in
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "register"}
                className={mode === "register" ? "active" : ""}
                onClick={() => { setMode("register"); setError(null); setNotice(null); }}
              >
                New organisation
              </button>
            </div>
          )}
          <h2>{heading}</h2>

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
            <div className="notice ok" role="status">
              <IconVerify size={15} />
              <span>{notice}</span>
            </div>
          )}
          {error && (
            <div className="notice bad" role="alert">
              {error}
            </div>
          )}

          <button className="btn primary auth-submit full" type="submit" disabled={busy}>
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
              className="auth-link"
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
            Sessions are httpOnly cookies with server-side expiry. No credentials are stored in the browser.{" "}
            <Link href="/" style={{ color: "var(--electric-teal)" }}>Back to the public site</Link>
          </p>
        </form>
      </div>
    </div>
  );
}

export const DEMO_ACCOUNTS = DEMO;
