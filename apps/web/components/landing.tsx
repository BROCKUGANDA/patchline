"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BrandMark, IconIncident, IconPhone, IconReport, IconRoute, IconTeam, IconVerify, IconWater } from "../components/icons";
import { Loom2D } from "../components/loom";
import type { LoomGraphDTO } from "../lib/types";

const PREVIEW: LoomGraphDTO = {
  nodes: [
    { id: "asset:1", kind: "ASSET", label: "North Gate Water Point", sublabel: "DEMO-WP-001", status: "DEGRADED", category: "WATER", severity: null, isDemo: true },
    { id: "incident:1", kind: "INCIDENT", label: "PL-DEMO-00001", sublabel: "No water at the pump", status: "AWAITING_REVIEW", category: "WATER", severity: "HIGH", isDemo: true },
    { id: "report:1", kind: "REPORT", label: "VOICE", sublabel: "first call", status: "RECORDED", category: null, severity: null, isDemo: true },
    { id: "report:2", kind: "REPORT", label: "VOICE", sublabel: "second call", status: "RECORDED", category: null, severity: null, isDemo: true },
    { id: "team:1", kind: "TEAM", label: "Water Response Unit", sublabel: "Response team", status: "PROPOSED", category: null, severity: null, isDemo: true },
  ],
  edges: [
    { id: "e1", source: "asset:1", target: "incident:1", kind: "ASSET_LINK", active: true },
    { id: "e2", source: "report:1", target: "incident:1", kind: "REPORT_LINK", active: true },
    { id: "e3", source: "report:2", target: "incident:1", kind: "REPORT_LINK", active: true },
    { id: "e4", source: "incident:1", target: "team:1", kind: "DISPATCH_LINK", active: true },
  ],
  generatedAt: new Date().toISOString(),
};

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3001";

const WORKFLOW = [
  { icon: IconPhone, title: "Call", text: "A resident dials one number and describes the problem in their own words." },
  { icon: IconReport, title: "Understand", text: "The voice agent extracts the asset, location and problem, asking only what it needs." },
  { icon: IconRoute, title: "Connect", text: "The correlation engine links related reports instead of opening duplicate cases." },
  { icon: IconTeam, title: "Coordinate", text: "An operator reviews a proposal, approves a team and the work order is created." },
  { icon: IconVerify, title: "Verify", text: "Field evidence is confirmed by an authorised reviewer before anything is called fixed." },
];

export function Landing() {
  const [number, setNumber] = useState<string | null>(null);
  const [outboundEnabled, setOutboundEnabled] = useState(false);
  const [callbackPhone, setCallbackPhone] = useState("");
  const [callbackBusy, setCallbackBusy] = useState(false);
  const [callbackMessage, setCallbackMessage] = useState<string | null>(null);
  const [callbackError, setCallbackError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_URL}/api/public/config`)
      .then((r) => r.json())
      .then((d: { phoneNumber?: string | null; outboundEnabled?: boolean }) => {
        setNumber(d.phoneNumber ?? null);
        setOutboundEnabled(Boolean(d.outboundEnabled));
      })
      .catch(() => {
        setNumber(null);
        setOutboundEnabled(false);
      });
  }, []);

  async function requestCallback() {
    setCallbackBusy(true);
    setCallbackMessage(null);
    setCallbackError(null);
    try {
      const res = await fetch(`${API_URL}/api/public/callback-request`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ phone: callbackPhone.trim() }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; note?: string };
      if (!res.ok) throw new Error(data.error ?? `Request failed (${res.status})`);
      setCallbackMessage(data.note ?? "Calling you now. Answer to speak with the agent.");
    } catch (err) {
      setCallbackError((err as Error).message);
    } finally {
      setCallbackBusy(false);
    }
  }

  return (
    <div>
      <header className="row spread p-24" style={{ maxWidth: 1300, margin: "0 auto", paddingBottom: 0 }}>
        <Link href="/" className="row gap-8" style={{ alignItems: "center" }}>
          <BrandMark size={30} />
          <strong style={{ fontFamily: "var(--font-display)", letterSpacing: "0.14em" }}>PATCHLINE</strong>
        </Link>
        <nav className="row gap-12" aria-label="Primary">
          <Link className="btn ghost" href="/console/">Operations console</Link>
          <Link className="btn primary" href="/console/login/">Sign in</Link>
        </nav>
      </header>

      <main style={{ maxWidth: 1300, margin: "0 auto", padding: "0 24px 80px" }}>
        <section style={{ padding: "72px 0 40px", maxWidth: 900 }}>
          <div className="eyebrow">Voice-to-action infrastructure intelligence</div>
          <h1 style={{ fontSize: "clamp(34px, 5vw, 58px)", lineHeight: 1.05, marginTop: 12 }}>
            Every broken connection leaves a signal.{" "}
            <span style={{ color: "var(--signal-lime)" }}>PATCHLINE turns that signal into action.</span>
          </h1>
          <p className="muted" style={{ fontSize: 16, maxWidth: 640, marginTop: 18 }}>
            One phone call reports a failed water point, a dark street or a collapsed drain.
            PATCHLINE understands the caller, connects duplicate reports, coordinates the response team
            and only calls the job done after verified repair evidence.
          </p>
          <div className="row gap-12 mt-24">
            <a className="btn primary" href={number ? `tel:${number}` : "#how-it-works"} style={{ fontSize: 15, padding: "12px 20px" }}>
              <IconPhone size={18} /> {number ? `Call ${number}` : "Report by phone"}
            </a>
            <Link className="btn" href="/console/">Open operations console</Link>
          </div>
          {!number && (
            <p className="tiny muted mt-8">
              The live telephone line appears here once the Twilio number is configured for this deployment.
            </p>
          )}
          {outboundEnabled && (
            <form
              className="stack gap-8 mt-16"
              aria-label="Request a callback"
              onSubmit={(e) => {
                e.preventDefault();
                void requestCallback();
              }}
            >
              <label className="small muted" htmlFor="callback-phone">Prefer we call you? Enter your number in international format.</label>
              <div className="row gap-8">
                <input
                  id="callback-phone"
                  className="input"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="+15551234567"
                  value={callbackPhone}
                  onChange={(e) => setCallbackPhone(e.target.value)}
                />
                <button className="btn" type="submit" disabled={callbackBusy || callbackPhone.trim().length < 7}>
                  {callbackBusy ? "Calling…" : "Call me"}
                </button>
              </div>
              {callbackMessage && <p className="small" role="status" style={{ color: "var(--electric-teal)", margin: 0 }}>{callbackMessage}</p>}
              {callbackError && <p className="small" role="alert" style={{ color: "var(--incident-coral)", margin: 0 }}>{callbackError}</p>}
            </form>
          )}
        </section>

        <section aria-label="Live product preview" className="grid cols-2" style={{ alignItems: "stretch" }}>
          <div className="panel" style={{ overflow: "hidden", minHeight: 320 }}>
            <div className="panel-head">
              <h3><IconIncident size={16} /> Operational preview</h3>
              <span className="badge demo">DEMO DATA</span>
            </div>
            <div style={{ height: 300 }}>
              <Loom2D graph={PREVIEW} selected={null} onSelect={() => undefined} />
            </div>
          </div>
          <div className="panel p-24 stack">
            <span className="eyebrow">What a call produces</span>
            <div className="stack gap-16">
              <div className="row gap-12">
                <IconWater size={20} />
                <div>
                  <strong>“No water from the hall pump.”</strong>
                  <div className="small muted">Category WATER · asset matched to North Gate Community Hall Water Point</div>
                </div>
              </div>
              <div className="row gap-12">
                <IconReport size={20} />
                <div>
                  <strong>Second caller, same pump.</strong>
                  <div className="small muted">Linked as a supporting report: one incident, two evidence threads.</div>
                </div>
              </div>
              <div className="row gap-12">
                <IconTeam size={20} />
                <div>
                  <strong>Operator approves the water unit.</strong>
                  <div className="small muted">Dispatch is proposed by AI, approved only by a human.</div>
                </div>
              </div>
              <div className="row gap-12">
                <IconVerify size={20} />
                <div>
                  <strong>Verified, not just marked done.</strong>
                  <div className="small muted">Field evidence plus reviewer confirmation before resolution.</div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section id="how-it-works" style={{ marginTop: 72 }}>
          <div className="eyebrow">The real workflow</div>
          <h2 style={{ marginTop: 8 }}>Call · Understand · Connect · Coordinate · Verify</h2>
          <div className="grid cols-4 mt-24" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))" }}>
            {WORKFLOW.map((s) => (
              <div key={s.title} className="panel p-16 stack">
                <span style={{ color: "var(--electric-teal)" }}><s.icon size={22} /></span>
                <strong>{s.title}</strong>
                <span className="small muted">{s.text}</span>
              </div>
            ))}
          </div>
        </section>

        <section id="console" style={{ marginTop: 72 }} className="grid cols-2">
          <div className="stack">
            <div className="eyebrow">Operations console</div>
            <h2>Designed for the people answering the phone and the people fixing the road.</h2>
            <p className="muted">
              A live operations environment: incidents, calls, assets, dispatch and verification in one
              tenant-isolated workspace. Demo mode ships with a seeded water-point scenario so you can explore
              without placing a call.
            </p>
            <div className="row gap-8">
              <Link className="btn primary" href="/console/login/">Sign in</Link>
              <Link className="btn" href="/console/">Open console</Link>
            </div>
            <div className="small muted">
              Demo accounts (seeded): admin@patchline.demo · reviewer@patchline.demo · field@patchline.demo ·
              password <code>patchline-demo</code>
            </div>
          </div>
          <div className="panel p-24">
            <div className="eyebrow">Multi-tenant by design</div>
            <div className="stack mt-16">
              <div className="row spread"><span>Water utilities & municipalities</span><span className="badge ok">WEDGE</span></div>
              <div className="row spread"><span>Electricity distribution</span><span className="badge muted">CONFIGURABLE</span></div>
              <div className="row spread"><span>Universities & industrial campuses</span><span className="badge muted">CONFIGURABLE</span></div>
              <div className="row spread"><span>Housing & property groups</span><span className="badge muted">CONFIGURABLE</span></div>
              <div className="divider" />
              <p className="small muted" style={{ margin: 0 }}>
                One flexible infrastructure model: configurable categories, assets, workflows and teams per organisation.
                Tenant isolation is enforced server-side on every query.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="row spread p-24 small muted" style={{ maxWidth: 1300, margin: "0 auto", borderTop: "1px solid var(--border)" }}>
        <span>PATCHLINE · Signal Fabric design system</span>
        <span>Built for the Twilio Voice AI Hackathon · Track 1</span>
      </footer>
    </div>
  );
}
