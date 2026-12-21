import type { FastifyRequest } from "fastify";

function firstHeader(value: string | string[] | undefined): string | undefined {
  const raw = Array.isArray(value) ? value[0] : value;
  return raw?.split(",")[0]?.trim() || undefined;
}

/**
 * Twilio signs the exact public URL it requested. A service can be reached on
 * its canonical custom domain and on its default Render hostname at the same
 * time (and during a domain migration), so accept the configured public URL
 * and the host the proxy actually presented.
 */
export function twilioSignatureUrls(request: FastifyRequest, path: string, configuredBase: string): string[] {
  const urls = new Set<string>();
  urls.add(`${configuredBase.replace(/\/$/, "")}${path}`);
  const host = firstHeader(request.headers["x-forwarded-host"]) ?? request.headers.host;
  const proto = firstHeader(request.headers["x-forwarded-proto"]) ?? request.protocol ?? "https";
  if (host) urls.add(`${proto}://${host}${path}`);
  return [...urls];
}

/** WebSocket variants of the same candidates (http → ws, https → wss). */
export function twilioWsSignatureUrls(request: FastifyRequest, pathWithQuery: string, configuredBase: string): string[] {
  return twilioSignatureUrls(request, pathWithQuery, configuredBase).map((url) => url.replace(/^http/, "ws"));
}
