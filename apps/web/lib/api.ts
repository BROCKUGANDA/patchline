// Same-origin by default: in the single-service deployment the API serves the
// exported web build, so relative URLs are correct without build-time env.
// Split-host local development can set NEXT_PUBLIC_API_URL=http://localhost:3001.
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "";

let lastReportAt = 0;
let lastReportKey = "";

/** Fire-and-forget client-error beacon (T-065). De-duped and self-guarded. */
export function reportClientError(message: string, extra?: { stack?: string; url?: string }) {
  const key = `${message}|${extra?.url ?? ""}`;
  const now = Date.now();
  if (key === lastReportKey && now - lastReportAt < 10_000) return;
  lastReportKey = key;
  lastReportAt = now;
  void fetch(`${API_URL}/api/client-errors`, {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      message,
      stack: extra?.stack,
      url: extra?.url ?? (typeof window !== "undefined" ? window.location.href : undefined),
      userAgent: typeof navigator !== "undefined" ? navigator.userAgent : undefined,
    }),
  }).catch(() => undefined);
}

export async function api<T>(
  path: string,
  init: RequestInit & { json?: unknown } = {},
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.json !== undefined) {
    headers.set("content-type", "application/json");
  }
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers,
    credentials: "include",
    body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
  });
  const text = await res.text();
  const data = text ? (JSON.parse(text) as unknown) : null;
  if (!res.ok) {
    const message =
      data && typeof data === "object" && "error" in data && typeof data.error === "string"
        ? data.error
        : `Request failed (${res.status})`;
    const err = new Error(message);
    (err as Error & { status?: number }).status = res.status;
    if (res.status >= 500) reportClientError(`API ${res.status} on ${path}: ${message}`);
    throw err;
  }
  return data as T;
}
