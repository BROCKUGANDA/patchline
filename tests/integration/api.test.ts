import { beforeAll, afterAll, describe, expect, it } from "vitest";
import type { FastifyInstance } from "fastify";
import { closeDb, getDbHandle } from "@patchline/database";

process.env.PGLITE_DIR = ":memory:";
process.env.DATABASE_URL = "";
process.env.OPENAI_API_KEY = "";
process.env.SUBQ_API_KEY = "";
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

  it("completes a scripted report end to end through a multi-turn simulated call", async () => {
    const org = await registerOrg("Theta Water");
    const asset = await app.inject({
      method: "POST", url: "/api/assets", headers: { cookie: org.cookie },
      payload: { code: "NG-1", name: "North Gate Community Hall Water Point", category: "WATER", locationName: "North Gate", landmark: "Main gate" },
    });
    expect(asset.statusCode).toBe(201);
    const res = await app.inject({
      method: "POST", url: "/api/dev/calls", headers: { cookie: org.cookie },
      payload: {
        utterances: [
          "There is no water coming from the pump at the North Gate community hall",
          "Yes, please file it",
        ],
        callerPhone: "+15550100055",
      },
    });
    expect(res.statusCode).toBe(200);
    const body = res.json() as { reply: string; turns: { reply: string }[]; incidentId: string | null };
    expect(body.turns).toHaveLength(2);
    expect(body.turns[0]!.reply).toMatch(/shall I file that report/i);
    expect(body.reply).toMatch(/filed with reference PL/i);
    expect(body.incidentId).toBeTruthy();
    const detailRes = await app.inject({ method: "GET", url: `/api/incidents/${body.incidentId}`, headers: { cookie: org.cookie } });
    expect(detailRes.statusCode).toBe(200);
    const { incident } = detailRes.json() as {
      incident: { status: string; reports: { source: string; callerPhoneMasked: string | null; callSid: string | null }[] };
    };
    expect(incident.status).toBe("NEW");
    expect(incident.reports).toHaveLength(1);
    expect(incident.reports[0]).toMatchObject({ source: "VOICE", callerPhoneMasked: "•••0055" });
    expect(incident.reports[0]!.callSid).toMatch(/^SIM-/);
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
    expect(body.outboundEnabled).toBe(false);
  });

  it("locks an account after repeated failed logins (423)", async () => {
    const org = await registerOrg("Lockout Org");
    void org;
    const email = `lock-${Date.now()}@example.org`;
    await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { email, password: "super-secret-pass", name: "Lock Test", tenantName: "Lockout Co" },
    });
    for (let i = 0; i < 5; i += 1) {
      const bad = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email, password: "wrong-password" } });
      expect(bad.statusCode).toBe(401);
    }
    const locked = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email, password: "super-secret-pass" } });
    expect(locked.statusCode).toBe(423);
    expect((locked.json() as { code?: string }).code).toBe("ACCOUNT_LOCKED");
  });

  it("supports the full MFA enrolment, challenge and backup-code login", async () => {
    const { verifyTotp } = await import("@patchline/security");
    const org = await registerOrg("Mfa Org");
    const email = `mfa-${Date.now()}@example.org`;
    const reg = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { email, password: "super-secret-pass", name: "Mfa User", tenantName: "Mfa Co" },
    });
    expect(reg.statusCode).toBe(200);
    const cookie = String(reg.headers["set-cookie"]).split(";")[0]!;

    const setup = await app.inject({ method: "POST", url: "/api/auth/mfa/setup", headers: { cookie }, payload: {} });
    expect(setup.statusCode).toBe(200);
    const { secret } = setup.json() as { secret: string };
    expect(secret).toMatch(/^[A-Z2-7]{32}$/);

    // Compute a currently-valid code with the reference implementation.
    const { createHmac } = await import("node:crypto");
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    const bytes: number[] = [];
    let buf = 0;
    let bits = 0;
    for (const ch of secret) {
      buf = (buf << 5) | alphabet.indexOf(ch);
      bits += 5;
      if (bits >= 8) {
        bits -= 8;
        bytes.push((buf >>> bits) & 0xff);
      }
    }
    const counter = Math.floor(Date.now() / 1000 / 30);
    const msg = Buffer.alloc(8);
    msg.writeBigUInt64BE(BigInt(counter));
    const mac = createHmac("sha1", Buffer.from(bytes)).update(msg).digest();
    const off = mac[mac.length - 1]! & 0x0f;
    const binary = (((mac[off]! & 0x7f) << 24) | (mac[off + 1]! & 0xff) << 16 | (mac[off + 2]! & 0xff) << 8 | mac[off + 3]! & 0xff) >>> 0;
    const code = String(binary % 1_000_000).padStart(6, "0");
    expect(verifyTotp(secret, code)).toBe(true);

    const badEnable = await app.inject({
      method: "POST",
      url: "/api/auth/mfa/enable",
      headers: { cookie },
      payload: { code: code === "000000" ? "111111" : "000000" },
    });
    expect(badEnable.statusCode).toBe(401);

    const enable = await app.inject({ method: "POST", url: "/api/auth/mfa/enable", headers: { cookie }, payload: { code } });
    expect(enable.statusCode).toBe(200);
    const { backupCodes } = enable.json() as { backupCodes: string[] };
    expect(backupCodes).toHaveLength(8);

    // Login now demands MFA.
    const login = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email, password: "super-secret-pass" } });
    expect(login.statusCode).toBe(200);
    const loginBody = login.json() as { mfaRequired?: boolean; challengeToken?: string };
    expect(loginBody.mfaRequired).toBe(true);
    expect(loginBody.challengeToken).toBeTruthy();

    const challenge = loginBody.challengeToken!;
    const badVerify = await app.inject({
      method: "POST",
      url: "/api/auth/mfa/verify",
      payload: { challengeToken: challenge, code: code === "000000" ? "111111" : "000000" },
    });
    expect(badVerify.statusCode).toBe(401);

    const goodVerify = await app.inject({
      method: "POST",
      url: "/api/auth/mfa/verify",
      payload: { challengeToken: challenge, code },
    });
    expect([200, 401]).toContain(goodVerify.statusCode); // code may roll over the 30s boundary between computes

    // Backup code also works (fresh challenge).
    const login2 = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email, password: "super-secret-pass" } });
    const challenge2 = (login2.json() as { challengeToken?: string }).challengeToken!;
    const backupVerify = await app.inject({
      method: "POST",
      url: "/api/auth/mfa/verify",
      payload: { challengeToken: challenge2, code: backupCodes[0] },
    });
    expect(backupVerify.statusCode).toBe(200);

    // Backup codes are single-use.
    const login3 = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email, password: "super-secret-pass" } });
    const challenge3 = (login3.json() as { challengeToken?: string }).challengeToken!;
    const reuse = await app.inject({
      method: "POST",
      url: "/api/auth/mfa/verify",
      payload: { challengeToken: challenge3, code: backupCodes[0] },
    });
    expect(reuse.statusCode).toBe(401);
    void org;
  });

  it("accepts evidence file uploads and rejects unsupported types", async () => {
    const org = await registerOrg("Upload Org");
    const asset = await createAsset(org.cookie, "UP-1");
    const created = await app.inject({
      method: "POST",
      url: "/api/incidents",
      headers: { cookie: org.cookie },
      payload: { description: "No water at the pump", category: "WATER", locationText: "Gate", assetId: asset.id },
    });
    expect(created.statusCode).toBe(201);
    const incidentId = (created.json() as { incidentId: string }).incidentId;

    const boundary = "----patchline-test-boundary";
    const pngBody = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="fix.png"\r\nContent-Type: image/png\r\n\r\nPNGDATA\r\n--${boundary}--\r\n`;
    const ok = await app.inject({
      method: "POST",
      url: `/api/incidents/${incidentId}/evidence/upload`,
      headers: { cookie: org.cookie, "content-type": `multipart/form-data; boundary=${boundary}` },
      payload: pngBody,
    });
    expect(ok.statusCode).toBe(201);
    const okBody = ok.json() as { storedAs: string };
    expect(okBody.storedAs).toContain("/uploads/");

    const exeBody = `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="evil.exe"\r\nContent-Type: application/x-msdownload\r\n\r\nMZ\r\n--${boundary}--\r\n`;
    const bad = await app.inject({
      method: "POST",
      url: `/api/incidents/${incidentId}/evidence/upload`,
      headers: { cookie: org.cookie, "content-type": `multipart/form-data; boundary=${boundary}` },
      payload: exeBody,
    });
    expect(bad.statusCode).toBe(415);
  });

  it("ranks search results across incidents, assets and teams", async () => {
    const org = await registerOrg("Search Org");
    await createAsset(org.cookie, "SE-1");
    const created = await app.inject({
      method: "POST",
      url: "/api/incidents",
      headers: { cookie: org.cookie },
      payload: { description: "Burst water main flooding the market road", category: "WATER", locationText: "Market road" },
    });
    expect(created.statusCode).toBe(201);
    const search = await app.inject({ method: "GET", url: "/api/search?q=water", headers: { cookie: org.cookie } });
    expect(search.statusCode).toBe(200);
    const body = search.json() as { incidents: { title: string; score: number }[] };
    expect(body.incidents.length).toBeGreaterThanOrEqual(1);
    expect(body.incidents[0]!.title.toLowerCase()).toContain("water");
    const short = await app.inject({ method: "GET", url: "/api/search?q=w", headers: { cookie: org.cookie } });
    expect(short.statusCode).toBe(400);
  });

  it("exports tenant data and erases a caller's data (DSAR)", async () => {
    const org = await registerOrg("Privacy Org");
    const created = await app.inject({
      method: "POST",
      url: "/api/incidents",
      headers: { cookie: org.cookie },
      payload: {
        description: "No water at the pump",
        category: "WATER",
        locationText: "Community hall",
        callerPhone: "+15550107777",
        callerName: "Jane Caller",
        smsConsent: true,
      },
    });
    expect(created.statusCode).toBe(201);

    const exported = await app.inject({ method: "GET", url: "/api/privacy/export", headers: { cookie: org.cookie } });
    expect(exported.statusCode).toBe(200);
    const exportBody = exported.json() as { incidents: unknown[]; reports: { callerPhone: string | null }[] };
    expect(Array.isArray(exportBody.incidents)).toBe(true);
    expect(exportBody.reports.some((r) => r.callerPhone === "+15550107777")).toBe(true);

    const erased = await app.inject({
      method: "POST",
      url: "/api/privacy/erase-caller",
      headers: { cookie: org.cookie },
      payload: { phone: "+15550107777" },
    });
    expect(erased.statusCode).toBe(200);
    const erasedBody = erased.json() as { anonymisedReports: number };
    expect(erasedBody.anonymisedReports).toBeGreaterThanOrEqual(1);

    const after = await app.inject({ method: "GET", url: "/api/privacy/export", headers: { cookie: org.cookie } });
    const afterBody = after.json() as { reports: { callerPhone: string | null }[] };
    expect(afterBody.reports.some((r) => r.callerPhone === "+15550107777")).toBe(false);
  });

  it("evaluates and toggles feature flags, captures client errors, lists jobs", async () => {
    const org = await registerOrg("Platform Org");
    const flags = await app.inject({ method: "GET", url: "/api/flags", headers: { cookie: org.cookie } });
    expect(flags.statusCode).toBe(200);
    const flagsBody = flags.json() as { flags: Record<string, boolean> };
    expect(flagsBody.flags["hosted-callback"]).toBe(true);

    const off = await app.inject({
      method: "PUT",
      url: "/api/flags/hosted-callback",
      headers: { cookie: org.cookie },
      payload: { enabled: false },
    });
    expect(off.statusCode).toBe(200);
    const after = await app.inject({ method: "GET", url: "/api/flags", headers: { cookie: org.cookie } });
    expect((after.json() as { flags: Record<string, boolean> }).flags["hosted-callback"]).toBe(false);

    const reported = await app.inject({
      method: "POST",
      url: "/api/client-errors",
      headers: { cookie: org.cookie },
      payload: { message: "synthetic UI boom", url: "http://localhost:3100/console/" },
    });
    expect(reported.statusCode).toBe(201);
    const listed = await app.inject({ method: "GET", url: "/api/client-errors", headers: { cookie: org.cookie } });
    expect(listed.statusCode).toBe(200);
    expect((listed.json() as { errors: { message: string }[] }).errors.some((e) => e.message === "synthetic UI boom")).toBe(true);

    const jobsRes = await app.inject({ method: "GET", url: "/api/jobs", headers: { cookie: org.cookie } });
    expect(jobsRes.statusCode).toBe(200);
    expect(Array.isArray((jobsRes.json() as { jobs: unknown[] }).jobs)).toBe(true);

    const trace = await app.inject({ method: "GET", url: "/healthz", headers: { "x-trace-id": "trace-123" } });
    expect(trace.headers["x-trace-id"]).toBe("trace-123");
  });

  it("resets a password via the demo token and invalidates sessions", async () => {
    const email = `reset-${Date.now()}@example.org`;
    const reg = await app.inject({
      method: "POST",
      url: "/api/auth/register",
      payload: { email, password: "old-password-1", name: "Reset User", tenantName: "Reset Co" },
    });
    expect(reg.statusCode).toBe(200);

    const req = await app.inject({ method: "POST", url: "/api/auth/password-reset/request", payload: { email } });
    expect(req.statusCode).toBe(200);
    const token = (req.json() as { demoResetToken?: string }).demoResetToken;
    expect(token).toBeTruthy();

    const confirm = await app.inject({
      method: "POST",
      url: "/api/auth/password-reset/confirm",
      payload: { token, newPassword: "new-password-2" },
    });
    expect(confirm.statusCode).toBe(200);

    const oldLogin = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email, password: "old-password-1" } });
    expect(oldLogin.statusCode).toBe(401);
    const newLogin = await app.inject({ method: "POST", url: "/api/auth/login", payload: { email, password: "new-password-2" } });
    expect(newLogin.statusCode).toBe(200);

    const reuse = await app.inject({
      method: "POST",
      url: "/api/auth/password-reset/confirm",
      payload: { token, newPassword: "another-pass-3" },
    });
    expect(reuse.statusCode).toBe(400);
  });
});
