import { afterEach, describe, expect, it, vi } from "vitest";
import { api, reportClientError } from "./api";

function mockFetch(impl: (url: string, init?: RequestInit) => Promise<unknown>) {
  const fn = vi.fn(async (url: string, init?: RequestInit) => impl(url, init));
  vi.stubGlobal("fetch", fn);
  return fn;
}

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("api client", () => {
  it("returns parsed JSON on success", async () => {
    mockFetch(async () => ({ ok: true, status: 200, text: async () => JSON.stringify({ ok: true }) }));
    await expect(api<{ ok: boolean }>("/api/auth/me")).resolves.toEqual({ ok: true });
  });

  it("throws with the server error message and status", async () => {
    mockFetch(async () => ({ ok: false, status: 403, text: async () => JSON.stringify({ error: "Forbidden thing" }) }));
    await expect(api("/api/incidents")).rejects.toMatchObject({ message: "Forbidden thing", status: 403 });
  });

  it("beacons 5xx errors to /api/client-errors (fire-and-forget)", async () => {
    const calls: string[] = [];
    mockFetch(async (url) => {
      calls.push(url);
      if (String(url).includes("/api/client-errors")) {
        return { ok: true, status: 201, text: async () => "{}" };
      }
      return { ok: false, status: 500, text: async () => JSON.stringify({ error: "Boom" }) };
    });
    await expect(api("/api/overview")).rejects.toMatchObject({ status: 500 });
    expect(calls.some((u) => String(u).includes("/api/client-errors"))).toBe(true);
  });

  it("reportClientError dedupes identical reports", async () => {
    const fn = mockFetch(async () => ({ ok: true, status: 201, text: async () => "{}" }));
    reportClientError("same error", { url: "http://x/y" });
    reportClientError("same error", { url: "http://x/y" });
    reportClientError("different error", { url: "http://x/y" });
    const errorPosts = fn.mock.calls.filter(([url]) => String(url).includes("/api/client-errors"));
    expect(errorPosts).toHaveLength(2);
  });
});
