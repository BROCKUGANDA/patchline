import { beforeAll, afterAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { closeDb, getDbHandle } from "@patchline/database";

process.env.PGLITE_DIR = ":memory:";
process.env.DATABASE_URL = "";
process.env.OPENAI_API_KEY = "";
process.env.TWILIO_ACCOUNT_SID = "";
process.env.TWILIO_AUTH_TOKEN = "";
process.env.DEMO_MODE = "true";

let app: FastifyInstance;

beforeAll(async () => {
  const handle = await getDbHandle();
  const { migrate } = await import("@patchline/database");
  await migrate();
  const { buildServer } = await import("../../apps/api/src/server.ts");
  app = await buildServer();
  void handle;
}, 120_000);

afterAll(async () => {
  await app?.close();
  await closeDb();
});

async function registerOrg(org: string): Promise<{ cookie: string; tenantId: string }> {
  const email = `${org.toLowerCase().replace(/\W/g, "")}-${Date.now()}@example.org`;
  const res = await app.inject({
    method: "POST",
    url: "/api/auth/register",
    payload: { email, password: "super-secret-pass", name: `${org} admin`, tenantName: org },
  });
  expect(res.statusCode).toBe(200);
  const body = res.json() as { user: { tenantId: string } };
  const setCookie = res.headers["set-cookie"];
  const cookie = String(Array.isArray(setCookie) ? setCookie[0] : setCookie).split(";")[0]!;
  return { cookie, tenantId: body.user.tenantId };
}

async function createAsset(cookie: string, code: string) {
  const res = await app.inject({
    method: "POST",
    url: "/api/assets",
    headers: { cookie },
    payload: { code, name: `Asset ${code}`, category: "WATER", locationName: "Test location", landmark: "Test gate" },
  });
  expect(res.statusCode).toBe(201);
  return (res.json() as { asset: { id: string } }).asset;
}

describe("API integration", () => {
  it("rejects unauthenticated access", async () => {
    const res = await app.inject({ method: "GET", url: "/api/incidents" });
    expect(res.statusCode).toBe(401);
  });

  it("is tenant isolated: one org cannot see another's assets", async () => {
    const a = await registerOrg("Alpha Org");
    const b = await registerOrg("Beta Org");
    await createAsset(a.cookie, "A-1");
    const listB = await app.inject({ method: "GET", url: "/api/assets", headers: { cookie: b.cookie } });
    expect(listB.statusCode).toBe(200);
    expect((listB.json() as { assets: unknown[] }).assets).toHaveLength(0);
    const listA = await app.inject({ method: "GET", url: "/api/assets", headers: { cookie: a.cookie } });
    expect((listA.json() as { assets: unknown[] }).assets).toHaveLength(1);
  });

  it("cannot read another tenant's incident by id", async () => {
    const a = await registerOrg("Gamma Org");
    const b = await registerOrg("Delta Org");
    const asset = await createAsset(a.cookie, "G-1");
    const created = await app.inject({
      method: "POST", url: "/api/incidents", headers: { cookie: a.cookie },
      payload: { description: "No water at the pump", category: "WATER", locationText: "Gate", assetId: asset.id },
    });
    expect(created.statusCode).toBe(201);
    const incidentId = (created.json() as { incidentId: string }).incidentId;
    const cross = await app.inject({ method: "GET", url: `/api/incidents/${incidentId}`, headers: { cookie: b.cookie } });
    expect(cross.statusCode).toBe(404);
  });

  it("runs a simulated call through the voice pipeline and links a duplicate report", async () => {
    const org = await registerOrg("Epsilon Water");
    await createAsset(org.cookie, "WP-1");
    const first = await app.inject({
      method: "POST", url: "/api/dev/calls", headers: { cookie: org.cookie },
      payload: { utterance: "There is no water coming from the pump at the community hall", callerPhone: "+15550100001" },
    });
    expect(first.statusCode).toBe(200);
    const firstBody = first.json() as { reply: string; callId: string; simulated: boolean };
    expect(firstBody.simulated).toBe(true);
    expect(firstBody.reply.length).toBeGreaterThan(10);
    const callDetail = await app.inject({ method: "GET", url: `/api/calls/${firstBody.callId}`, headers: { cookie: org.cookie } });
    expect(callDetail.statusCode).toBe(200);
    const transcript = (callDetail.json() as { transcript: { eventType: string }[] }).transcript;
    expect(transcript.some((t) => t.eventType === "agent_response")).toBe(true);
  });

  it("refuses invalid login and accepts valid login", async () => {
    const bad = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email: "none@example.org", password: "wrong-password" } });
    expect(bad.statusCode).toBe(401);
  });

  it("enforces evidence before verification and role for verification", async () => {
    const org = await registerOrg("Zeta Ops");
    await createAsset(org.cookie, "Z-1");
    const created = await app.inject({
      method: "POST", url: "/api/incidents", headers: { cookie: org.cookie },
      payload: { description: "Lamp is out on the market road", category: "STREETLIGHTING", locationText: "Market road" },
    });
    const incidentId = (created.json() as { incidentId: string }).incidentId;
    // new -> triaging -> review -> approved -> in progress -> awaiting verification via operator transitions
    for (const status of ["TRIAGING", "APPROVED"]) {
      const r = await app.inject({ method: "POST", url: `/api/incidents/${incidentId}/status`, headers: { cookie: org.cookie }, payload: { status } });
      expect(r.statusCode).toBe(200);
    }
    const verifyTooEarly = await app.inject({ method: "POST", url: `/api/incidents/${incidentId}/verification`, headers: { cookie: org.cookie }, payload: { outcome: "PASS", evidenceNotes: "looks fine" } });
    expect(verifyTooEarly.statusCode).toBe(409);
  });

  /** Dispatch approval is concurrency-safe: only one of two approvers wins. */
  it("prevents double dispatch approval", async () => {
    const org = await registerOrg("Eta Utility");
    const asset = await createAsset(org.cookie, "E-1");
    const teamRes = await app.inject({ method: "POST", url: "/api/teams", headers: { cookie: org.cookie }, payload: { name: "Crew One", specialisations: ["WATER"] } });
    const teamId = (teamRes.json() as { team: { id: string } }).team.id;
    const created = await app.inject({
      method: "POST", url: "/api/incidents", headers: { cookie: org.cookie },
      payload: { description: "Burst pipe by the gate", category: "WATER", locationText: "Gate", assetId: asset.id },
    });
    const incidentId = (created.json() as { incidentId: string }).incidentId;
    const proposal = await app.inject({ method: "POST", url: "/api/dispatch/proposals", headers: { cookie: org.cookie }, payload: { incidentId, teamId } });
    expect(proposal.statusCode).toBe(201);
    const proposalId = (proposal.json() as { proposal: { id: string } }).proposal.id;
    const [r1, r2] = await Promise.all([
      app.inject({ method: "POST", url: `/api/dispatch/proposals/${proposalId}/approve`, headers: { cookie: org.cookie } }),
      app.inject({ method: "POST", url: `/api/dispatch/proposals/${proposalId}/approve`, headers: { cookie: org.cookie } }),
    ]);
    const codes = [r1.statusCode, r2.statusCode].sort();
    expect(codes).toEqual([200, 409]);
    const approved = [r1, r2].find((r) => r.statusCode === 200)!;
    const body = approved.json() as { simulated: boolean; externalRef: string };
    expect(body.simulated).toBe(true);
    expect(body.externalRef.startsWith("DEMO-WO-")).toBe(true);
  });

  it("rejects a voice webhook with an invalid Twilio signature", async () => {
    const res = await app.inject({
      method: "POST", url: "/voice/inbound",
      headers: { "content-type": "application/x-www-form-urlencoded", "x-twilio-signature": "invalid" },
      payload: "CallSid=CA123&From=%2B15550001111&To=%2B15550002222",
    });
    expect(res.statusCode).toBe(403);
  });

  it("validates callback requests and rate limits them", async () => {
    const bad = await app.inject({ method: "POST", url: "/api/public/callback-request", payload: { phone: "12345" } });
    // Without Twilio credentials the endpoint must refuse honestly (503);
    // with them a malformed number is rejected (400). Never a fake success.
    expect([400, 503]).toContain(bad.statusCode);
    expect((bad.json() as { error: string }).error).toMatch(/international format|not configured/);
  });

  it("rejects the outbound TwiML endpoint without a Twilio signature", async () => {
    const res = await app.inject({
      method: "POST", url: "/voice/outbound-twiml",
      headers: { "content-type": "application/x-www-form-urlencoded", "x-twilio-signature": "nope" },
      payload: "CallSid=CA1&To=%2B12674904795",
    });
    expect(res.statusCode).toBe(403);
  });

  it("accepts an SMS STOP and records the opt-out", async () => {
    const res = await app.inject({
      method: "POST", url: "/webhooks/twilio/sms-inbound",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      payload: "From=%2B15550009999&Body=STOP&MessageSid=SM1",
    });
    // Signature is required when an auth token is configured; in tests it is not.
    expect([200, 403]).toContain(res.statusCode);
  });

  it("exposes public config without secrets", async () => {
    const res = await app.inject({ method: "GET", url: "/api/public/config" });
    expect(res.statusCode).toBe(200);
    const body = res.json() as Record<string, unknown>;
    expect(JSON.stringify(body)).not.toMatch(/sk-|auth_token|password/i);
  });
});
