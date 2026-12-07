import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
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
