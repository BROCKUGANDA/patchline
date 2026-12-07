import Fastify, { type FastifyError } from "fastify";
import websocket from "@fastify/websocket";
import cors from "@fastify/cors";
import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import fastifyStatic from "@fastify/static";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { getDbHandle } from "@patchline/database";
import { config } from "./config.ts";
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

  const webDist = resolve(process.cwd(), "apps", "web", "out");
  if (existsSync(webDist)) {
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
  await app.listen({ port: cfg.port, host: cfg.host });
  const db = await getDbHandle();
  if (db.mode === "pglite") {
    app.log.info(`Embedded PostgreSQL (PGlite) at ${cfg.pgliteDir}`);
  }
}
