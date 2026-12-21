"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  BrandMark,
  IconAnalytics,
  IconAsset,
  IconCall,
  IconDispatch,
  IconIncident,
  IconIntegrations,
  IconPhone,
  IconReport,
  IconRoute,
  IconTeam,
  IconVerify,
} from "../components/icons";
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
  generatedAt: "2026-01-01T00:00:00.000Z",
};

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

const WORKFLOW = [
  { icon: IconPhone, title: "Call", text: "A resident dials one number and describes the problem in their own words." },
  { icon: IconReport, title: "Understand", text: "The voice agent extracts the asset, location and problem, asking only what it needs." },
  { icon: IconRoute, title: "Connect", text: "The correlation engine links related reports instead of opening duplicate cases." },
  { icon: IconTeam, title: "Coordinate", text: "An operator reviews a proposal, approves a team and the work order is created." },
  { icon: IconVerify, title: "Verify", text: "Field evidence is confirmed by an authorised reviewer before anything is called fixed." },
];

const OUTCOMES = [
  { icon: IconReport, title: "“No water from the hall pump.”", text: "Category WATER · matched to North Gate Community Hall Water Point." },
  { icon: IconRoute, title: "Second caller, same pump.", text: "Linked as a supporting report: one incident, two evidence threads." },
  { icon: IconTeam, title: "Operator approves the water unit.", text: "Dispatch is proposed by AI and approved only by a human." },
  { icon: IconVerify, title: "Verified, not just marked done.", text: "Field evidence plus reviewer confirmation before resolution." },
];

const AUDIENCE = [
  { title: "Water utilities & municipalities", text: "One number residents already trust, mapped onto assets, crews and verification." },
  { title: "Electricity distribution", text: "Faults, dark streets and transformer issues triaged from a natural conversation." },
  { title: "Universities & industrial campuses", text: "Facilities teams hear about a broken line from the person standing next to it." },
  { title: "Housing & property groups", text: "Maintenance calls become located, linked and evidence-checked work." },
];

const MODULES = [
  { icon: IconCall, title: "Call centre", text: "Live transcripts, agent tool calls and a clearly-labelled call simulator." },
  { icon: IconIncident, title: "Incidents", text: "Every individual report preserved with correlation reasoning and audit trail." },
  { icon: IconAsset, title: "Assets & dispatch", text: "Registry, proposals, human approval and response-team workload." },
  { icon: IconAnalytics, title: "Analytics & integrations", text: "Measured rates only, with sparse data labelled honestly." },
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
    <div className="landing">
      <header className="landing-header">
        <div className="landing-header-inner">
          <Link href="/" className="brand-lockup" aria-label="PATCHLINE home">
            <BrandMark size={30} />
            <strong>PATCHLINE</strong>
          </Link>
          <nav className="landing-nav" aria-label="Primary">
            <a className="link" href="#how-it-works">How it works</a>
            <a className="link" href="#who-it-is-for">Who it&apos;s for</a>
            <a className="link" href="#console">Operations console</a>
            <Link className="btn ghost" href="/console/">Open console</Link>
            <Link className="btn primary" href="/console/login/">Sign in</Link>
          </nav>
        </div>
      </header>

      <main className="landing-main">
        <section className="hero">
          <div className="hero-copy">
            <span className="eyebrow">Twilio Conversation Relay · Voice AI</span>
            <h1>
              Every broken connection leaves a signal.{" "}
              <em>PATCHLINE turns that signal into action.</em>
            </h1>
            <p>
              One phone call reports a failed water point, a dark street or a collapsed drain.
              PATCHLINE understands the caller, connects duplicate reports, coordinates the response team
              and only calls the job done after verified repair evidence.
            </p>
            <div className="hero-cta">
              <a className="btn primary hero-call" href={number ? `tel:${number}` : "#how-it-works"}>
                <IconPhone size={18} />
                {number ? `Call ${number}` : "Report by phone"}
              </a>
              <Link className="btn hero-secondary" href="/console/">
                Open operations console
              </Link>
            </div>
            {outboundEnabled && (
              <form
                className="callback-form"
                aria-label="Request a callback"
                onSubmit={(e) => {
                  e.preventDefault();
                  void requestCallback();
                }}
              >
                <label htmlFor="callback-phone">Prefer we call you? Enter your number in international format.</label>
                <div className="callback-row">
                  <input
                    id="callback-phone"
                    className="input"
                    type="tel"
                    inputMode="tel"
                    autoComplete="tel"
                    placeholder="+256765162414"
                    value={callbackPhone}
                    onChange={(e) => setCallbackPhone(e.target.value)}
                  />
                  <button className="btn primary" type="submit" disabled={callbackBusy || callbackPhone.trim().length < 7}>
                    {callbackBusy ? "Calling…" : "Call me"}
                  </button>
                </div>
                {callbackMessage && (
                  <p className="notice ok" role="status" style={{ margin: 0 }}>
                    {callbackMessage}
                  </p>
                )}
                {callbackError && (
                  <p className="notice bad" role="alert" style={{ margin: 0 }}>
                    {callbackError}
                  </p>
                )}
                <span className="tiny muted">
                  Outbound calls are placed live through Twilio from the same voice agent. Dialling in always works.
                </span>
              </form>
            )}
            {!number && (
              <p className="tiny muted mt-8">
                The live telephone line appears here once the Twilio number is configured for this deployment.
              </p>
            )}
          </div>

          <aside className="hero-panel" aria-label="What a call produces">
            <div className="hero-panel-head">
              <span className="eyebrow plain">Live call pipeline</span>
              <span className="badge live">Conversation Relay</span>
            </div>
            <div className="hero-panel-row">
              <span className="dotbox"><IconPhone size={15} /></span>
              <div>
                <strong>Caller speaks in their own words</strong>
                <span>“No water from the pump at the community hall.”</span>
              </div>
              <span className="signal-wave" aria-hidden="true">
                <i /><i /><i /><i /><i /><i />
              </span>
            </div>
            <div className="hero-loom">
              <Loom2D graph={PREVIEW} selected={null} onSelect={() => undefined} />
            </div>
            <div className="stack gap-8 mt-16">
              {OUTCOMES.map((o) => {
                const Icon = o.icon;
                return (
                  <div key={o.title} className="hero-panel-row" style={{ marginTop: 0 }}>
                    <span className="dotbox"><Icon size={15} /></span>
                    <div>
                      <strong>{o.title}</strong>
                      <span>{o.text}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </aside>
        </section>

        <section id="how-it-works">
          <div className="section-head">
            <span className="eyebrow">The real workflow</span>
            <h2>Call · Understand · Connect · Coordinate · Verify</h2>
            <p>
              Five stages, one shared record. Every move from a spoken sentence to a verified repair is a
              persisted event with an actor, a timestamp and an audit trail.
            </p>
          </div>
          <div className="workflow-grid">
            {WORKFLOW.map((s, idx) => {
              const Icon = s.icon;
              return (
                <article key={s.title} className="panel step-card">
                  <div className="step-num">
                    <span>STEP {String(idx + 1).padStart(2, "0")}</span>
                    <span aria-hidden="true">→</span>
                  </div>
                  <span className="step-icon"><Icon size={20} /></span>
                  <strong>{s.title}</strong>
                  <p>{s.text}</p>
                </article>
              );
            })}
          </div>
        </section>

        <section id="who-it-is-for" className="landing-split">
          <div>
            <div className="section-head" style={{ marginTop: 0 }}>
              <span className="eyebrow">Who it&apos;s for</span>
              <h2>Infrastructure teams that hear about failures from people, not sensors.</h2>
              <p>
                One flexible infrastructure model: configurable categories, assets, workflows and teams per
                organisation. Tenant isolation is enforced server-side on every query.
              </p>
            </div>
            <div className="panel p-16 mt-16">
              {AUDIENCE.map((a) => (
                <div key={a.title} className="audience-row">
                  <span className="tick"><IconVerify size={13} /></span>
                  <div>
                    <strong>{a.title}</strong>
                    <span>{a.text}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div className="panel p-24 stack">
            <span className="eyebrow">Honest by construction</span>
            <h3>What is real, and what is demonstration data</h3>
            <div className="stack gap-8 small">
              <div className="row spread"><span>Twilio Conversation Relay voice, DTMF, barge-in, reconnect</span><span className="badge ok">LIVE</span></div>
              <div className="row spread"><span>Language model + tool calling (or labelled fallback)</span><span className="badge ok">LIVE</span></div>
              <div className="row spread"><span>Seeded water-point scenario &amp; assets</span><span className="badge demo">DEMO DATA</span></div>
              <div className="row spread"><span>Work-order adapter without an external system</span><span className="badge demo">SIMULATED EXTERNAL</span></div>
              <div className="row spread"><span>AI proposes dispatches; humans approve and verify</span><span className="badge info">POLICY</span></div>
            </div>
            <div className="divider" />
            <div className="small muted">
              Demo accounts (seeded): <code>admin@patchline.demo</code> · <code>reviewer@patchline.demo</code> ·{" "}
              <code>field@patchline.demo</code> — password <code>patchline-demo</code>
            </div>
            <div className="row gap-8">
              <Link className="btn primary" href="/console/login/">Sign in to the console</Link>
              <Link className="btn" href="/console/">Preview without signing in</Link>
            </div>
          </div>
        </section>

        <section id="console">
          <div className="section-head">
            <span className="eyebrow">Operations console</span>
            <h2>Designed for the people answering the phone and the people fixing the road.</h2>
            <p>
              A live operations environment: incidents, calls, assets, dispatch and verification in one
              tenant-isolated workspace. Demo mode ships with a seeded water-point scenario so you can explore
              without placing a call.
            </p>
          </div>
          <div className="landing-split">
            <div className="panel console-preview">
              <div className="panel-head">
                <h3><IconIncident size={16} /> Operational preview</h3>
                <span className="badge demo">DEMO DATA</span>
              </div>
              <div className="console-preview-loom">
                <Loom2D graph={PREVIEW} selected={null} onSelect={() => undefined} />
              </div>
            </div>
            <div className="stack gap-12">
              {MODULES.map((m) => {
                const Icon = m.icon;
                return (
                  <div key={m.title} className="panel p-16 row gap-12" style={{ alignItems: "flex-start" }}>
                    <span className="dotbox" style={{ width: 34, height: 34, borderRadius: 10, display: "grid", placeItems: "center", border: "1px solid var(--border)", background: "rgba(9,18,19,0.6)", color: "var(--electric-teal)", flex: "none" }}>
                      <Icon size={16} />
                    </span>
                    <div>
                      <strong className="small">{m.title}</strong>
                      <div className="small muted">{m.text}</div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer-inner">
          <span className="row gap-8"><BrandMark size={18} /> PATCHLINE · Signal Fabric design system</span>
          <span>Built for the Twilio Voice AI Hackathon · Track 1</span>
          <span><a href="https://github.com/BROCKUGANDA/patchline" rel="noreferrer">Source · MIT licence</a></span>
        </div>
      </footer>
    </div>
  );
}
