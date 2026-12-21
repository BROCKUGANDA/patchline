import { existsSync } from "node:fs";
import { dirname, resolve } from "node:path";

// Load .env from the repo root regardless of cwd (workspace scripts run from
// apps/api). Walk up from this module and from cwd until a .env is found.
function findEnvFile(): string | null {
  const starts = [import.meta.dirname, process.cwd()];
  for (const start of starts) {
    let dir = start;
    for (let i = 0; i < 6; i += 1) {
      const candidate = resolve(dir, ".env");
      if (existsSync(candidate)) return candidate;
      const parent = dirname(dir);
      if (parent === dir) break;
      dir = parent;
    }
  }
  return null;
}

const envPath = findEnvFile();
if (envPath) process.loadEnvFile(envPath);

export interface AppConfig {
  port: number;
  host: string;
  publicBaseUrl: string;
  apiBaseUrl: string;
  databaseUrl: string | null;
  pgliteDir: string;
  /** Root for mutable local state (PGlite data + evidence uploads). Point at a persistent disk in production. */
  dataDir: string;
  twilio: {
    accountSid: string | null;
    authToken: string | null;
    phoneNumber: string | null;
    messagingNumber: string | null;
  };
  openai: { apiKey: string | null; model: string; baseUrl: string | null };
  subq: { apiKey: string | null; model: string; baseUrl: string };
  sessionTtlHours: number;
  cookieSecure: boolean;
  demoMode: boolean;
  corsOrigins: string[];
  workOrderRest: { baseUrl: string | null; token: string | null; tenantKey: string } | null;
}

function int(value: string | undefined, fallback: number): number {
  const n = Number.parseInt(value ?? "", 10);
  return Number.isFinite(n) ? n : fallback;
}

const REPO_DATA_DIR = resolve(import.meta.dirname, "..", "..", "..", "data");

export function loadConfig(env = process.env): AppConfig {
  const webBase = env.WEB_BASE_URL ?? "http://localhost:3100";
  const apiBase = env.API_BASE_URL ?? "http://localhost:3001";
  const dataDir = env.DATA_DIR || REPO_DATA_DIR;
  return {
    port: int(env.PORT, 3001),
    host: env.HOST ?? "0.0.0.0",
    publicBaseUrl: webBase,
    apiBaseUrl: apiBase,
    databaseUrl: env.DATABASE_URL || null,
    pgliteDir: env.PGLITE_DIR || resolve(dataDir, "pglite"),
    dataDir,
    twilio: {
      accountSid: env.TWILIO_ACCOUNT_SID || null,
      authToken: env.TWILIO_AUTH_TOKEN || null,
      phoneNumber: env.TWILIO_PHONE_NUMBER || null,
      messagingNumber: env.TWILIO_MESSAGING_NUMBER || env.TWILIO_PHONE_NUMBER || null,
    },
    openai: {
      apiKey: env.OPENAI_API_KEY || null,
      model: env.OPENAI_MODEL || "gpt-4.1-mini",
      baseUrl: env.OPENAI_BASE_URL || null,
    },
    subq: {
      apiKey: env.SUBQ_API_KEY || null,
      model: env.SUBQ_MODEL || "subq-savant-latest",
      baseUrl: env.SUBQ_BASE_URL || "https://api.subq.ai/v1",
    },
    sessionTtlHours: int(env.SESSION_TTL_HOURS, 12),
    cookieSecure: env.NODE_ENV === "production",
    demoMode: env.DEMO_MODE !== "false",
    corsOrigins: (env.CORS_ORIGINS ?? `${webBase},http://localhost:3100`).split(",").map((s) => s.trim()).filter(Boolean),
    workOrderRest:
      env.WORK_ORDER_BASE_URL && env.WORK_ORDER_TOKEN
        ? { baseUrl: env.WORK_ORDER_BASE_URL, token: env.WORK_ORDER_TOKEN, tenantKey: env.WORK_ORDER_TENANT_KEY ?? "default" }
        : null,
  };
}

let singleton: AppConfig | null = null;
export function config(): AppConfig {
  singleton ??= loadConfig();
  return singleton;
}
