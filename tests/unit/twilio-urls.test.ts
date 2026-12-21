import { describe, expect, it } from "vitest";
import type { FastifyRequest } from "fastify";
import { twilioSignatureUrls, twilioWsSignatureUrls } from "../../apps/api/src/twilio-urls.ts";

function req(headers: Record<string, string>, protocol = "http"): FastifyRequest {
  return { headers, protocol } as unknown as FastifyRequest;
}

describe("twilio signature URL candidates", () => {
  it("accepts the configured public URL and the host that was actually requested", () => {
    const urls = twilioSignatureUrls(
      req({ host: "patchline-3i4e.onrender.com", "x-forwarded-proto": "https" }, "http"),
      "/voice/inbound",
      "https://patchline.aiazimara.com/",
    );
    expect(urls).toEqual([
      "https://patchline.aiazimara.com/voice/inbound",
      "https://patchline-3i4e.onrender.com/voice/inbound",
    ]);
  });

  it("uses x-forwarded-host and the first value of comma lists", () => {
    const urls = twilioSignatureUrls(
      req({ host: "internal:3001", "x-forwarded-host": "edge.example.test, proxy.internal", "x-forwarded-proto": "https, http" }),
      "/voice/status",
      "https://canonical.example.test",
    );
    expect(urls).toContain("https://canonical.example.test/voice/status");
    expect(urls).toContain("https://edge.example.test/voice/status");
  });

  it("falls back to request protocol and host in local development", () => {
    const urls = twilioSignatureUrls(req({ host: "localhost:3001" }, "http"), "/voice/inbound", "http://localhost:3001");
    expect(urls).toEqual(["http://localhost:3001/voice/inbound"]);
  });

  it("builds wss candidates for the relay upgrade signature", () => {
    const urls = twilioWsSignatureUrls(
      req({ host: "patchline-3i4e.onrender.com", "x-forwarded-proto": "https" }),
      "/voice/relay?callSid=CA1",
      "https://patchline.aiazimara.com",
    );
    expect(urls).toEqual([
      "wss://patchline.aiazimara.com/voice/relay?callSid=CA1",
      "wss://patchline-3i4e.onrender.com/voice/relay?callSid=CA1",
    ]);
  });
});
