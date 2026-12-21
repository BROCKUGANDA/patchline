import { describe, expect, it } from "vitest";
import { escapeXml, buildConversationRelayTwiml, buildSayTwiml, relayEventKey } from "@patchline/voice-engine";
import { createHmac } from "node:crypto";
import { hashPassword, maskPhone, newBackupCodes, newTotpSecret, redactSensitive, signRelayCapability, totpUri, validateTwilioSignature, verifyPassword, verifyRelayCapability, verifyTotp, WindowRateLimiter } from "@patchline/security";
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
  it("enables DTMF, speech barge-in, echo filtering and reconnect on the relay", () => {
    const twiml = buildConversationRelayTwiml({ wsUrl: "wss://x/relay", greeting: "Hi" });
    expect(twiml).toContain('interruptible="speech"');
    expect(twiml).toContain('dtmfDetection="true"');
    expect(twiml).toContain('echoPromptFiltering="true"');
    expect(twiml).toContain('applicationReconnect="true"');
    expect(twiml).toContain('speechTimeout="auto"');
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

describe("TOTP MFA primitives", () => {
  /** Reference RFC 6238 SHA-1 implementation to cross-check the package logic. */
  function refCode(secretB32: string, nowMs: number, digits = 6): string {
    const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
    const clean = secretB32.toUpperCase().replace(/=+$/, "");
    const bytes: number[] = [];
    let buffer = 0;
    let bits = 0;
    for (const ch of clean) {
      buffer = (buffer << 5) | alphabet.indexOf(ch);
      bits += 5;
      if (bits >= 8) {
        bits -= 8;
        bytes.push((buffer >>> bits) & 0xff);
      }
    }
    const key = Buffer.from(bytes);
    const counter = Math.floor(nowMs / 1000 / 30);
    const msg = Buffer.alloc(8);
    msg.writeBigUInt64BE(BigInt(counter));
    const mac = createHmac("sha1", key).update(msg).digest();
    const offset = mac[mac.length - 1]! & 0x0f;
    const binary = (((mac[offset]! & 0x7f) << 24) | (mac[offset + 1]! & 0xff) << 16 | (mac[offset + 2]! & 0xff) << 8 | mac[offset + 3]! & 0xff) >>> 0;
    return String(binary % 10 ** digits).padStart(digits, "0");
  }

  it("generates 32-char base32 secrets, distinct per call", () => {
    const a = newTotpSecret();
    const b = newTotpSecret();
    expect(a).toMatch(/^[A-Z2-7]{32}$/);
    expect(a).not.toBe(b);
  });

  it("verifies a correct code and rejects wrong/expired ones", () => {
    const secret = newTotpSecret();
    const now = 1_700_000_000_000;
    const code = refCode(secret, now);
    expect(verifyTotp(secret, code, { now })).toBe(true);
    expect(verifyTotp(secret, code, { now: now + 30_000 })).toBe(true); // within ±1 window
    expect(verifyTotp(secret, code, { now: now + 120_000 })).toBe(false); // outside window
    const wrong = code === "000000" ? "111111" : "000000";
    expect(verifyTotp(secret, wrong, { now })).toBe(false);
  });

  it("rejects malformed codes without throwing", () => {
    const secret = newTotpSecret();
    expect(verifyTotp(secret, "")).toBe(false);
    expect(verifyTotp(secret, "abcdef")).toBe(false);
    expect(verifyTotp(secret, "12345")).toBe(false);
    expect(verifyTotp(secret, "1234567")).toBe(false);
  });

  it("formats backup codes and builds otpauth URIs", () => {
    const codes = newBackupCodes(8);
    expect(codes).toHaveLength(8);
    expect(codes[0]).toMatch(/^[0-9A-F]{4}-[0-9A-F]{4}$/);
    const uri = totpUri("PATCHLINE", "a@b.c", "SECRET");
    expect(uri).toContain("otpauth://totp/");
    expect(uri).toContain("secret=SECRET");
    expect(uri).toContain("issuer=PATCHLINE");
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
