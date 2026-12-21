import Fastify, { type FastifyError } from "fastify";
import websocket from "@fastify/websocket";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import multipart from "@fastify/multipart";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { getDbHandle, migrate } from "@patchline/database";
import { config } from "./config.ts";
import { seedDemoOrganisation } from "./seed-demo.ts";
import "./auth.ts";
import { EventBus } from "./events.ts";
import { authRoutes } from "./routes/auth.ts";
import { assetRoutes } from "./routes/assets.ts";
import { incidentRoutes } from "./routes/incidents.ts";
import { dispatchRoutes } from "./routes/dispatch.ts";
import { overviewRoutes } from "./routes/overview.ts";
import { voiceRoutes } from "./routes/voice.ts";
import { devRoutes } from "./routes/dev.ts";
import { callbackRoutes } from "./routes/callback.ts";
import { privacyRoutes } from "./routes/privacy.ts";
import { platformRoutes } from "./routes/platform.ts";
import { resolveSession, SESSION_COOKIE } from "./auth.ts";
import { workOrderAdapter } from "./providers.ts";

export async function buildServer(opts: { logger?: boolean } = {}) {
  const cfg = config();
  const handle = await getDbHandle();
  const app = Fastify({
    logger: opts.logger ?? false,
    trustProxy: true,
    bodyLimit: 1024 * 1024,
  });

  app.decorate("db", handle.db);
  app.decorate("eventBus", new EventBus());
  app.decorate("workOrderAdapter", workOrderAdapter());

  await app.register(cors, { origin: cfg.corsOrigins, credentials: true });
  await app.register(cookie);
  await app.register(rateLimit, { max: 240, timeWindow: "1 minute" });
  await app.register(websocket);
  await app.register(multipart, { limits: { fileSize: 10 * 1024 * 1024, files: 1 } });

  app.addContentTypeParser(["application/x-www-form-urlencoded", "text/xml"], { parseAs: "string" }, (_req, body, done) => {
    const text = body.toString();
    if (text.trim().startsWith("<")) return done(null, { _xml: text });
    done(null, Object.fromEntries(new URLSearchParams(text)));
  });

  app.addHook("onRequest", async (request) => {
    const token = request.cookies[SESSION_COOKIE];
    request.auth = await resolveSession(app.db, token);
    request.tenantId = request.auth?.user.tenantId ?? null;
  });

  app.get("/healthz", async () => ({ ok: true, mode: handle.mode, at: new Date().toISOString() }));

  await app.register(authRoutes);
  await app.register(assetRoutes);
  await app.register(incidentRoutes);
  await app.register(dispatchRoutes);
  await app.register(overviewRoutes);
  await app.register(voiceRoutes);
  await app.register(devRoutes);
  await app.register(callbackRoutes);
  await app.register(privacyRoutes);
  await app.register(platformRoutes);

  // Correlation/trace propagation (T-099 groundwork): honour inbound
  // x-request-id/x-trace-id, otherwise mint one; echo it on every response
  // and attach it to child loggers via Fastify's request id.
  app.addHook("onRequest", async (request, reply) => {
    const incoming = request.headers["x-trace-id"] ?? request.headers["x-request-id"];
    const traceId = typeof incoming === "string" && incoming.trim() ? incoming.trim().slice(0, 100) : request.id;
    (request as unknown as { traceId: string }).traceId = traceId;
    reply.header("x-trace-id", traceId);
  });

  // Workspace scripts run with cwd=apps/api, so anchor the exported web build
  // to the repo root (this file lives at <root>/apps/api/src) with a cwd fallback.
  const webDist = [
    resolve(import.meta.dirname, "..", "..", "..", "apps", "web", "out"),
    resolve(process.cwd(), "apps", "web", "out"),
  ].find((candidate) => existsSync(candidate));
  if (webDist) {
    await app.register(fastifyStatic, { root: webDist, prefix: "/" });
  }

  app.setErrorHandler((error: FastifyError, request, reply) => {
    request.log.error(error);
    const status = error.statusCode && error.statusCode >= 400 ? error.statusCode : 500;
    reply.code(status).send({ error: status === 500 ? "Internal server error" : error.message, code: error.code });
  });

  return app;
}

if (process.argv[1] && process.argv[1].endsWith("server.ts")) {
  const cfg = config();
  const app = await buildServer({ logger: true });
  // Apply migrations before accepting traffic so a fresh deployment disk is
  // immediately usable instead of erroring on missing tables.
  const applied = await migrate();
  if (applied.length) app.log.info(`Applied ${applied.length} database migration(s)`);
  await app.listen({ port: cfg.port, host: cfg.host });
  const db = await getDbHandle();
  if (db.mode === "pglite") {
    app.log.info(`Embedded PostgreSQL (PGlite) at ${cfg.pgliteDir}`);
  }
  // Demo deployments self-seed their first boot (fresh persistent disk or
  // ephemeral filesystem). Set AUTO_SEED_DEMO=false to start empty.
  if (cfg.demoMode && process.env.AUTO_SEED_DEMO !== "false") {
    try {
      const seeded = await seedDemoOrganisation(app);
      if (seeded.created) app.log.info("Seeded demo organisation and demonstration world");
    } catch (err) {
      app.log.error({ err }, "Demo seed failed (continuing with existing data)");
    }
  }
}
