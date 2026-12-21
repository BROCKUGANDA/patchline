import { createHash, createHmac, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import twilio from "twilio";

const scrypt = promisify(scryptCb) as (
  password: string,
  salt: Buffer,
  keylen: number,
) => Promise<Buffer>;

/** scrypt password hash: `scrypt$<salt hex>$<hash hex>`. */
export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(16);
  const hash = await scrypt(password, salt, 64);
  return `scrypt$${salt.toString("hex")}$${hash.toString("hex")}`;
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const [scheme, saltHex, hashHex] = stored.split("$");
  if (scheme !== "scrypt" || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, "hex");
  const actual = await scrypt(password, Buffer.from(saltHex, "hex"), expected.length);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

export function newOpaqueToken(prefix = "plk"): string {
  return `${prefix}_${randomBytes(32).toString("base64url")}`;
}

/**
 * Validates a Twilio webhook signature (X-Twilio-Signature) over the exact
 * public URL plus sorted POST params. Returns false when auth token is absent.
 */
export function validateTwilioSignature(
  authToken: string | undefined,
  signature: string | undefined,
  url: string,
  params: Record<string, string>,
): boolean {
  if (!authToken || !signature) return false;
  return twilio.validateRequest(authToken, signature, url, params);
}

/**
 * Validates the Twilio signature for a WebSocket upgrade: Twilio signs the
 * wss URL plus the query parameters of the relay connection.
 */
export function validateTwilioWebSocketSignature(
  authToken: string | undefined,
  signature: string | undefined,
  wsUrl: string,
  query: Record<string, string>,
): boolean {
  return validateTwilioSignature(authToken, signature, wsUrl, query);
}

const RELAY_CAPABILITY_DOMAIN = "patchline:relay-capability:v1";
// Covers a full ConversationRelay call: with applicationReconnect enabled,
// Twilio re-opens the same signed WSS URL after a drop, so the token must
// stay valid for the length of the call rather than only the first dial.
const RELAY_CAPABILITY_TTL_MS = 4 * 60 * 60_000;

function relayCapabilityPayload(callSid: string, tenantId: string, expiresAt: number): string {
  return `${RELAY_CAPABILITY_DOMAIN}|${callSid}|${tenantId}|${expiresAt}`;
}

/**
 * Issues a short-lived, unguessable capability token for a relay WebSocket.
 * The token is bound to the call and tenant and is only embedded in the WSS
 * URL returned by a signature-validated TwiML response, so it authorises the
 * upgrade even when Twilio does not send X-Twilio-Signature on the WS handshake.
 */
export function signRelayCapability(
  authToken: string,
  callSid: string,
  tenantId: string,
  options: { ttlMs?: number; now?: number } = {},
): { token: string; expiresAt: number } {
  const now = options.now ?? Date.now();
  const expiresAt = now + (options.ttlMs ?? RELAY_CAPABILITY_TTL_MS);
  const mac = createHmac("sha256", authToken)
    .update(relayCapabilityPayload(callSid, tenantId, expiresAt), "utf8")
    .digest();
  return { token: `${expiresAt}.${mac.toString("base64url")}`, expiresAt };
}

/** Constant-time verification of a relay capability token for the given call/tenant. */
export function verifyRelayCapability(
  authToken: string | null | undefined,
  callSid: string,
  tenantId: string,
  token: string | undefined,
  options: { now?: number } = {},
): boolean {
  if (!authToken || !callSid || !tenantId || !token) return false;
  const dot = token.indexOf(".");
  if (dot <= 0 || dot === token.length - 1) return false;
  const expiresAt = Number(token.slice(0, dot));
  const providedSig = token.slice(dot + 1);
  if (!Number.isFinite(expiresAt) || expiresAt <= 0) return false;
  if (expiresAt <= (options.now ?? Date.now())) return false;
  const expected = createHmac("sha256", authToken)
    .update(relayCapabilityPayload(callSid, tenantId, expiresAt), "utf8")
    .digest();
  let provided: Buffer;
  try {
    provided = Buffer.from(providedSig, "base64url");
  } catch {
    return false;
  }
  return provided.length === expected.length && timingSafeEqual(provided, expected);
}

const PHONE_RE = /\+?\d[\d\s().-]{6,}\d/g;

/** Masks phone numbers and long digit runs in free text before persisting/logging. */
export function redactSensitive(text: string): string {
  return text.replace(PHONE_RE, (match) => {
    const digits = match.replace(/\D/g, "");
    if (digits.length < 7) return match;
    return `${match.startsWith("+") ? "+" : ""}•••${digits.slice(-3)}`;
  });
}

export function maskPhone(phone: string | null | undefined): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 4 ? `•••${digits.slice(-4)}` : "•••";
}

/** Generates a random base32 TOTP secret (for authenticator apps). */
export function newTotpSecret(): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bytes = randomBytes(20);
  let out = "";
  let buffer = 0;
  let bits = 0;
  for (const byte of bytes) {
    buffer = (buffer << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      out += alphabet[(buffer >>> bits) & 31];
    }
  }
  return out;
}

function base32Decode(input: string): Buffer {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = input.toUpperCase().replace(/=+$/, "");
  const out: number[] = [];
  let buffer = 0;
  let bits = 0;
  for (const ch of clean) {
    const value = alphabet.indexOf(ch);
    if (value < 0) throw new Error("invalid base32");
    buffer = (buffer << 5) | value;
    bits += 5;
    if (bits >= 8) {
      bits -= 8;
      out.push((buffer >>> bits) & 0xff);
    }
  }
  return Buffer.from(out);
}

function totpCode(secret: string, counter: number, digits = 6): string {
  const key = base32Decode(secret);
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac("sha1", key).update(msg).digest();
  const offset = mac[mac.length - 1]! & 0x0f;
  const binary =
    (((mac[offset]! & 0x7f) << 24) | ((mac[offset + 1]! & 0xff) << 16) | ((mac[offset + 2]! & 0xff) << 8) | (mac[offset + 3]! & 0xff)) >>> 0;
  return String(binary % 10 ** digits).padStart(digits, "0");
}

/**
 * Verifies a TOTP code with a ±1 step window (30s steps). Constant-time per
 * candidate. Rejects non-numeric/short inputs without throwing.
 */
export function verifyTotp(secret: string, code: string, options: { now?: number; window?: number; digits?: number } = {}): boolean {
  const digits = options.digits ?? 6;
  const window = options.window ?? 1;
  const clean = (code ?? "").replace(/\s/g, "");
  if (!/^\d+$/.test(clean) || clean.length !== digits) return false;
  let counter: number;
  try {
    counter = Math.floor((options.now ?? Date.now()) / 1000 / 30);
  } catch {
    return false;
  }
  const provided = Buffer.from(clean, "utf8");
  for (let delta = -window; delta <= window; delta += 1) {
    const candidate = Buffer.from(totpCode(secret, counter + delta, digits), "utf8");
    if (candidate.length === provided.length && timingSafeEqual(candidate, provided)) return true;
  }
  return false;
}

/** Generates single-use MFA backup codes (plaintext returned once; store hashes). */
export function newBackupCodes(count = 8): string[] {
  return Array.from({ length: count }, () => randomBytes(4).toString("hex").toUpperCase().replace(/(.{4})/, "$1-"));
}

/** Builds the otpauth:// URI for authenticator enrolment. */
export function totpUri(issuer: string, account: string, secret: string): string {
  const label = `${encodeURIComponent(issuer)}:${encodeURIComponent(account)}`;
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&digits=6&period=30`;
}

/** Fixed-window in-memory rate limiter; Redis-backed in multi-instance deploys. */
export class WindowRateLimiter {
  private hits = new Map<string, { count: number; resetAt: number }>();

  constructor(
    private readonly limit: number,
    private readonly windowMs: number,
  ) {}

  take(key: string, now = Date.now()): boolean {
    const entry = this.hits.get(key);
    if (!entry || entry.resetAt <= now) {
      this.hits.set(key, { count: 1, resetAt: now + this.windowMs });
      return true;
    }
    if (entry.count >= this.limit) return false;
    entry.count += 1;
    return true;
  }

  prune(now = Date.now()): void {
    for (const [key, entry] of this.hits) if (entry.resetAt <= now) this.hits.delete(key);
  }
}
