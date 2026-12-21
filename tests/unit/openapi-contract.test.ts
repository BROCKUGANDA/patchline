import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { closeDb, getDbHandle, migrate } from "@patchline/database";

process.env.PGLITE_DIR = ":memory:";
process.env.DATABASE_URL = "";
process.env.TWILIO_ACCOUNT_SID = "";
process.env.TWILIO_AUTH_TOKEN = "";
process.env.OPENAI_API_KEY = "";
process.env.SUBQ_API_KEY = "";
process.env.DEMO_MODE = "true";

let implemented = new Set<string>();
let documented = new Set<string>();

beforeAll(async () => {
  await getDbHandle();
  await migrate();
  const { buildServer } = await import("../../apps/api/src/server.ts");
  const app = await buildServer();
  // Fastify v5 printRoutes({commonPrefix:false}) renders a tree; reconstruct
  // full paths from indentation, expand method lists, normalise :param -> {param}.
  const tree = (app as unknown as { printRoutes: (o: object) => string }).printRoutes({ commonPrefix: false });
  const stack: string[] = [""];
  for (const line of tree.split(/\r?\n/)) {
    const m = line.match(/^([│├└─\s]*?)(?:├──|└──)\s+(\S+)\s*\(([^)]*)\)/);
    if (!m) continue;
    const depth = Math.floor(m[1]!.replace(/[│└]/g, " ").length / 4);
    const segment = m[2]!;
    const methods = m[3]!.split(",").map((s) => s.trim()).filter((s) => s && s !== "HEAD");
    stack.length = depth + 1;
    const parent = stack[depth] ?? "";
    const full = segment.startsWith("/") ? `${parent}${segment}` : `${parent}/${segment}`;
    stack[depth + 1] = full;
    const path = full.replace(/:([A-Za-z0-9_]+)/g, "{$1}");
    for (const method of methods) implemented.add(`${method} ${path}`);
  }
  await app.close();

  const spec = parse(readFileSync(join(process.cwd(), "docs", "api", "openapi.yaml"), "utf8")) as {
    paths: Record<string, Record<string, unknown>>;
  };
  for (const [path, methods] of Object.entries(spec.paths)) {
    for (const method of Object.keys(methods)) {
      documented.add(`${method.toUpperCase()} ${path}`);
    }
  }
}, 120_000);

afterAll(async () => {
  await closeDb();
});

describe("OpenAPI contract (T-070)", () => {
  it("documents every implemented route", () => {
    // OPTIONS /* is the automatic CORS preflight route — not part of the contract.
    const missing = [...implemented].filter((r) => !documented.has(r) && r !== "OPTIONS /*").sort();
    expect(missing).toEqual([]);
  });

  it("documents no phantom routes (allowlist only)", () => {
    // /voice/relay is documented; a couple of Fastify-injected routes
    // (documentation/static) are intentionally not part of the REST contract.
    const allow = new Set(["GET /", "GET /*", "HEAD /*", "OPTIONS /*"]);
    const phantom = [...documented].filter((r) => !implemented.has(r) && !allow.has(r)).sort();
    expect(phantom).toEqual([]);
  });

  it("has a concrete version and cookie security scheme", () => {
    const spec = parse(readFileSync(join(process.cwd(), "docs", "api", "openapi.yaml"), "utf8")) as any;
    expect(spec.openapi).toMatch(/^3\./);
    expect(spec.info.version).toBeTruthy();
    expect(spec.components.securitySchemes.cookieAuth.name).toBe("patchline_session");
  });
});
