import { describe, expect, it } from "vitest";
import { escapeXml, buildConversationRelayTwiml, buildSayTwiml, relayEventKey } from "@patchline/voice-engine";
import { hashPassword, maskPhone, redactSensitive, signRelayCapability, validateTwilioSignature, verifyPassword, verifyRelayCapability, WindowRateLimiter } from "@patchline/security";
import { ToolRegistry } from "@patchline/agent";
import twilio from "twilio";

describe("voice TwiML", () => {
  it("escapes XML in the greeting", () => {
    const twiml = buildConversationRelayTwiml({ wsUrl: "wss://x/relay?a=1&b=2", greeting: 'Hi <there> & "you"' });
    expect(twiml).toContain("<ConversationRelay");
    expect(twiml).toContain("welcomeGreeting=\"Hi &lt;there&gt; &amp; &quot;you&quot;\"");
    expect(twiml).toContain("url=\"wss://x/relay?a=1&amp;b=2\"");
    expect(twiml).toContain("<Connect>");
  });
  it("builds a say with hangup", () => {
    expect(buildSayTwiml("Bye", { hangup: true })).toContain("<Hangup/>");
  });
  it("escapes all five XML entities", () => {
    expect(escapeXml(`<&>"'`)).toBe("&lt;&amp;&gt;&quot;&apos;");
  });
  it("builds idempotency keys per call/sequence/type", () => {
    expect(relayEventKey("CA1", 4, "prompt")).toBe("CA1:4:prompt");
    expect(relayEventKey("CA1", 4, "prompt")).not.toBe(relayEventKey("CA1", 5, "prompt"));
  });
});

describe("security", () => {
  it("hashes and verifies passwords", async () => {
    const hash = await hashPassword("correct horse battery");
    expect(hash.startsWith("scrypt$")).toBe(true);
    expect(await verifyPassword("correct horse battery", hash)).toBe(true);
    expect(await verifyPassword("wrong", hash)).toBe(false);
  });

  it("rejects missing or invalid Twilio signatures", () => {
    expect(validateTwilioSignature(undefined, "sig", "https://x/voice", {})).toBe(false);
    expect(validateTwilioSignature("token", undefined, "https://x/voice", {})).toBe(false);
    expect(validateTwilioSignature("token", "bogus", "https://x/voice", { CallSid: "CA1" })).toBe(false);
  });

  it("accepts a correct Twilio signature", () => {
    const token = "1234567890abcdef";
    const url = "https://example.com/voice/inbound";
    const params = { CallSid: "CA123", From: "+15551234567", To: "+15559876543" };
    const signature = (twilio as unknown as { getExpectedTwilioSignature: (t: string, u: string, p: Record<string, string>) => string }).getExpectedTwilioSignature(token, url, params);
    expect(validateTwilioSignature(token, signature, url, params)).toBe(true);
    expect(validateTwilioSignature(token, signature, url, { ...params, CallSid: "CA999" })).toBe(false);
  });

  it("redacts phone numbers in transcripts", () => {
    expect(redactSensitive("call me on +1 555 010 0009 tomorrow")).toBe("call me on +•••009 tomorrow");
    expect(maskPhone("+15550100009")).toBe("•••0009");
    expect(maskPhone(null)).toBeNull();
  });

  it("rate limits per key window", () => {
    const limiter = new WindowRateLimiter(2, 1000);
    expect(limiter.take("a", 0)).toBe(true);
    expect(limiter.take("a", 10)).toBe(true);
    expect(limiter.take("a", 20)).toBe(false);
    expect(limiter.take("b", 20)).toBe(true);
    expect(limiter.take("a", 1100)).toBe(true);
  });
});

describe("relay capability token", () => {
  const secret = "test-auth-token";
  const callSid = "CA1234567890abcdef";
  const tenantId = "11111111-2222-3333-4444-555555555555";

  it("round-trips for the matching call and tenant", () => {
    const { token, expiresAt } = signRelayCapability(secret, callSid, tenantId, { now: 1000, ttlMs: 60_000 });
    expect(expiresAt).toBe(61_000);
    expect(verifyRelayCapability(secret, callSid, tenantId, token, { now: 2000 })).toBe(true);
  });

  it("is bound to callSid and tenantId", () => {
    const { token } = signRelayCapability(secret, callSid, tenantId);
    expect(verifyRelayCapability(secret, "CA_OTHER", tenantId, token)).toBe(false);
    expect(verifyRelayCapability(secret, callSid, "other-tenant", token)).toBe(false);
  });

  it("rejects a wrong signature and a different secret", () => {
    const { token } = signRelayCapability(secret, callSid, tenantId);
    const expiresAt = token.slice(0, token.indexOf("."));
    const wrongSig = "A".repeat(43);
    expect(verifyRelayCapability(secret, callSid, tenantId, `${expiresAt}.${wrongSig}`)).toBe(false);
    expect(verifyRelayCapability("another-secret", callSid, tenantId, token)).toBe(false);
  });

  it("rejects expired tokens", () => {
    const { token } = signRelayCapability(secret, callSid, tenantId, { now: 1000, ttlMs: 100 });
    expect(verifyRelayCapability(secret, callSid, tenantId, token, { now: 1050 })).toBe(true);
    expect(verifyRelayCapability(secret, callSid, tenantId, token, { now: 2000 })).toBe(false);
  });

  it("rejects missing or malformed tokens and absent secrets", () => {
    const { token } = signRelayCapability(secret, callSid, tenantId);
    expect(verifyRelayCapability(secret, callSid, tenantId, undefined)).toBe(false);
    expect(verifyRelayCapability(null, callSid, tenantId, token)).toBe(false);
    expect(verifyRelayCapability(secret, "", tenantId, token)).toBe(false);
    expect(verifyRelayCapability(secret, callSid, tenantId, "not-a-token")).toBe(false);
    expect(verifyRelayCapability(secret, callSid, tenantId, `${token.split(".")[0]}.`)).toBe(false);
  });

  it("does not embed the secret, callSid or tenantId in the token", () => {
    const { token } = signRelayCapability(secret, callSid, tenantId, { now: 1000 });
    expect(token).not.toContain(secret);
    expect(token).not.toContain(callSid);
    expect(token).not.toContain(tenantId);
  });
});

describe("tool registry", () => {
  const make = () =>
    new ToolRegistry().register({
      name: "echo",
      description: "echoes",
      parameters: { type: "object", properties: { n: { type: "number" } } },
      handler: async (args) => ({ ok: true, data: { doubled: Number(args.n) * 2 } }),
    });

  const ctx = { tenantId: "t", callId: null, callSid: null, callerPhone: null, sessionId: "s" };

  it("invokes a registered tool", async () => {
    const res = await make().invoke("echo", JSON.stringify({ n: 3 }), ctx);
    expect(res.ok).toBe(true);
    expect(res.data).toEqual({ doubled: 6 });
  });
  it("rejects unknown tools", async () => {
    expect((await make().invoke("nope", "{}", ctx)).ok).toBe(false);
  });
  it("rejects malformed arguments without throwing", async () => {
    const res = await make().invoke("echo", "{not json", ctx);
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/Malformed/);
  });
  it("rejects non-object arguments", async () => {
    expect((await make().invoke("echo", "[1,2]", ctx)).ok).toBe(false);
  });
  it("exposes model tool definitions", () => {
    expect(make().definitions()[0]!.name).toBe("echo");
  });
});
