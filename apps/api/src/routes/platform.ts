import type { FastifyInstance } from "fastify";
import { and, eq } from "drizzle-orm";
import { schema } from "@patchline/database";
import { requireAuth, requireRole, tenantScope } from "../auth.ts";
import { recordAudit } from "../audit.ts";
import { listJobs } from "../services/jobs.ts";

/** Canonical flag keys (kill switches / progressive rollout, T-087). */
export const FLAG_KEYS = {
  HOSTED_CALLBACK: "hosted-callback",
  SIMULATED_VOICE: "simulated-voice",
  FILE_UPLOADS: "file-uploads",
  RANKED_SEARCH: "ranked-search",
} as const;

/**
 * Resolves a flag for a tenant: tenant row wins, then global row, then the
 * code default (true for the kill-switch set above unless overridden).
 */
export async function isFlagEnabled(
  app: FastifyInstance,
  tenantId: string | null,
  key: string,
  fallback = true,
): Promise<boolean> {
  const rows = await app.db
    .select({ enabled: schema.featureFlags.enabled, tenantId: schema.featureFlags.tenantId })
    .from(schema.featureFlags)
    .where(eq(schema.featureFlags.key, key));
  const tenantRow = tenantId ? rows.find((r) => r.tenantId === tenantId) : undefined;
  if (tenantRow) return tenantRow.enabled;
  const globalRow = rows.find((r) => r.tenantId === null);
  if (globalRow) return globalRow.enabled;
  return fallback;
}

export async function platformRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/flags", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const rows = await app.db.select().from(schema.featureFlags);
    const effective = async (key: string, fallback = true) => isFlagEnabled(app, tenantId, key, fallback);
    const out: Record<string, boolean> = {};
    for (const key of Object.values(FLAG_KEYS)) out[key] = await effective(key);
    return { flags: out, overrides: rows.filter((r) => r.tenantId === tenantId || r.tenantId === null) };
  });

  app.put("/api/flags/:key", async (request, reply) => {
    if (!requireRole(request, reply, "ADMIN")) return;
    const tenantId = tenantScope(request);
    const { key } = request.params as { key: string };
    const body = (request.body ?? {}) as { enabled?: boolean; scope?: string; description?: string };
    if (typeof body.enabled !== "boolean") return reply.code(400).send({ error: "enabled (boolean) is required" });
    const scopeTenantId = body.scope === "global" ? null : tenantId;
    const existing = await app.db
      .select()
      .from(schema.featureFlags)
      .where(scopeTenantId ? and(eq(schema.featureFlags.tenantId, scopeTenantId), eq(schema.featureFlags.key, key)) : and(eq(schema.featureFlags.key, key), eq(schema.featureFlags.tenantId, scopeTenantId as never)))
      .limit(1);
    const row = existing[0];
    if (row) {
      await app.db
        .update(schema.featureFlags)
        .set({ enabled: body.enabled, updatedBy: request.auth!.user.email, updatedAt: new Date() })
        .where(eq(schema.featureFlags.id, row.id));
    } else {
      await app.db.insert(schema.featureFlags).values({
        tenantId: scopeTenantId,
        key,
        enabled: body.enabled,
        description: body.description ?? "",
        updatedBy: request.auth!.user.email,
      });
    }
    await recordAudit(app.db, {
      tenantId,
      actorType: "OPERATOR",
      actorId: request.auth!.user.id,
      actorName: request.auth!.user.name,
      action: "FEATURE_FLAG_SET",
      detail: `${key}=${body.enabled} (${body.scope ?? "tenant"})`,
    });
    return { ok: true, key, enabled: body.enabled };
  });

  app.post("/api/client-errors", async (request, reply) => {
    const body = (request.body ?? {}) as { message?: string; stack?: string; url?: string; userAgent?: string; traceId?: string };
    const message = typeof body.message === "string" ? body.message.slice(0, 2000) : "";
    if (!message) return reply.code(400).send({ error: "message is required" });
    await app.db.insert(schema.clientErrors).values({
      tenantId: request.tenantId ?? null,
      userId: request.auth?.user.id ?? null,
      message,
      stack: typeof body.stack === "string" ? body.stack.slice(0, 8000) : null,
      url: typeof body.url === "string" ? body.url.slice(0, 1000) : null,
      userAgent: typeof body.userAgent === "string" ? body.userAgent.slice(0, 500) : null,
      traceId: typeof body.traceId === "string" ? body.traceId.slice(0, 100) : null,
    });
    return reply.code(201).send({ ok: true });
  });

  app.get("/api/client-errors", async (request, reply) => {
    if (!requireRole(request, reply, "REVIEWER")) return;
    const tenantId = tenantScope(request);
    const rows = await app.db
      .select()
      .from(schema.clientErrors)
      .where(eq(schema.clientErrors.tenantId, tenantId))
      .orderBy(schema.clientErrors.createdAt)
      .limit(100);
    return { errors: rows.reverse() };
  });

  app.get("/api/jobs", async (request, reply) => {
    if (!requireRole(request, reply, "OPERATOR")) return;
    const tenantId = tenantScope(request);
    const jobs = await listJobs(app.db, tenantId);
    return { jobs };
  });
}
