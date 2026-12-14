import type { FastifyInstance } from "fastify";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { AssetInputSchema, type AssetDTO } from "@patchline/contracts";
import { schema } from "@patchline/database";
import { requireAuth, requireRole, tenantScope } from "../auth.ts";
import { recordAudit } from "../audit.ts";

function toDto(row: typeof schema.infrastructureAssets.$inferSelect, openIncidents = 0): AssetDTO {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    category: row.category,
    description: row.description,
    locationName: row.locationName,
    landmark: row.landmark,
    lat: row.lat,
    lng: row.lng,
    condition: row.condition,
    isDemo: row.isDemo,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    openIncidents,
  };
}

export async function assetRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/assets", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const { q, includeArchived } = request.query as { q?: string; includeArchived?: string };
    const rows = await app.db
      .select()
      .from(schema.infrastructureAssets)
      .where(
        and(
          eq(schema.infrastructureAssets.tenantId, tenantId),
          includeArchived === "true" ? sql`true` : sql`${schema.infrastructureAssets.archivedAt} IS NULL`,
          q ? sql`(lower(${schema.infrastructureAssets.name}) LIKE ${`%${q.toLowerCase()}%`} OR lower(${schema.infrastructureAssets.code}) LIKE ${`%${q.toLowerCase()}%`} OR lower(${schema.infrastructureAssets.locationName}) LIKE ${`%${q.toLowerCase()}%`})` : sql`true`,
        ),
      )
      .orderBy(desc(schema.infrastructureAssets.createdAt))
      .limit(300);
    const counts = await app.db
      .select({ assetId: schema.incidents.assetId, n: sql<number>`count(*)::int` })
      .from(schema.incidents)
      .where(and(eq(schema.incidents.tenantId, tenantId), sql`${schema.incidents.status} NOT IN ('CLOSED','VERIFIED_RESOLVED','REJECTED')`))
      .groupBy(schema.incidents.assetId);
    const countMap = new Map(counts.map((c) => [c.assetId, c.n]));
    return { assets: rows.map((r) => toDto(r, countMap.get(r.id) ?? 0)) };
  });

  // NOTE: static segment routes (/export) must be registered before /:id so
  // the parametric handler never shadows them. Fastify prefers static routes,
  // but keeping this order makes the intent explicit and future-proof.
  app.get("/api/assets/export", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const rows = await app.db.select().from(schema.infrastructureAssets).where(eq(schema.infrastructureAssets.tenantId, tenantId));
    const header = "code,name,category,location_name,landmark,lat,lng,condition,is_demo,archived_at";
    const lines = rows.map((r) =>
      [r.code, r.name, r.category, r.locationName, r.landmark, r.lat ?? "", r.lng ?? "", r.condition, r.isDemo, r.archivedAt?.toISOString() ?? ""]
        .map((v) => `"${String(v).replace(/"/g, '""')}"`)
        .join(","),
    );
    reply.header("Content-Type", "text/csv");
    reply.header("Content-Disposition", 'attachment; filename="assets.csv"');
    return [header, ...lines].join("\n");
  });

  app.get("/api/assets/:id", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const { id } = request.params as { id: string };
    const rows = await app.db
      .select()
      .from(schema.infrastructureAssets)
      .where(and(eq(schema.infrastructureAssets.id, id), eq(schema.infrastructureAssets.tenantId, tenantId)))
      .limit(1);
    if (!rows[0]) return reply.code(404).send({ error: "Asset not found" });
    const incidents = await app.db
      .select({ id: schema.incidents.id, reference: schema.incidents.reference, status: schema.incidents.status, title: schema.incidents.title, createdAt: schema.incidents.createdAt, severity: schema.incidents.severity })
      .from(schema.incidents)
      .where(and(eq(schema.incidents.tenantId, tenantId), eq(schema.incidents.assetId, id)))
      .orderBy(desc(schema.incidents.createdAt))
      .limit(50);
    return {
      asset: toDto(rows[0]),
      incidents: incidents.map((i) => ({ ...i, createdAt: i.createdAt.toISOString() })),
    };
  });

  app.post("/api/assets", async (request, reply) => {
    if (!requireRole(request, reply, "OPERATOR")) return;
    const tenantId = tenantScope(request);
    const parsed = AssetInputSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid asset", details: parsed.error.flatten() });
    const d = parsed.data;
    try {
      const rows = await app.db
        .insert(schema.infrastructureAssets)
        .values({
          tenantId,
          code: d.code,
          name: d.name,
          category: d.category,
          description: d.description,
          locationName: d.locationName,
          landmark: d.landmark,
          lat: d.lat ?? null,
          lng: d.lng ?? null,
          condition: d.condition ?? "UNKNOWN",
          isDemo: d.isDemo ?? false,
        })
        .returning();
      await recordAudit(app.db, { tenantId, actorType: "OPERATOR", actorId: request.auth!.user.id, actorName: request.auth!.user.name, action: "ASSET_CREATED", detail: `Asset ${d.code} ${d.name}` });
      app.eventBus.publish(tenantId, "asset.created", { assetId: rows[0]!.id, name: d.name });
      return reply.code(201).send({ asset: toDto(rows[0]!) });
    } catch (err) {
      if (String((err as Error).message).includes("duplicate")) return reply.code(409).send({ error: "Asset code already exists" });
      throw err;
    }
  });

  app.patch("/api/assets/:id", async (request, reply) => {
    if (!requireRole(request, reply, "OPERATOR")) return;
    const tenantId = tenantScope(request);
    const { id } = request.params as { id: string };
    const parsed = AssetInputSchema.partial().safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid asset" });
    const d = parsed.data;
    const rows = await app.db
      .update(schema.infrastructureAssets)
      .set({
        ...(d.name !== undefined ? { name: d.name } : {}),
        ...(d.description !== undefined ? { description: d.description } : {}),
        ...(d.locationName !== undefined ? { locationName: d.locationName } : {}),
        ...(d.landmark !== undefined ? { landmark: d.landmark } : {}),
        ...(d.condition !== undefined ? { condition: d.condition } : {}),
        ...(d.lat !== undefined ? { lat: d.lat } : {}),
        ...(d.lng !== undefined ? { lng: d.lng } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(schema.infrastructureAssets.id, id), eq(schema.infrastructureAssets.tenantId, tenantId)))
      .returning();
    if (!rows[0]) return reply.code(404).send({ error: "Asset not found" });
    await recordAudit(app.db, { tenantId, actorType: "OPERATOR", actorId: request.auth!.user.id, actorName: request.auth!.user.name, action: "ASSET_UPDATED", detail: `Asset ${rows[0].code} updated` });
    return { asset: toDto(rows[0]) };
  });

  app.delete("/api/assets/:id", async (request, reply) => {
    if (!requireRole(request, reply, "ADMIN")) return;
    const tenantId = tenantScope(request);
    const { id } = request.params as { id: string };
    const rows = await app.db
      .update(schema.infrastructureAssets)
      .set({ archivedAt: new Date(), condition: "ARCHIVED" })
      .where(and(eq(schema.infrastructureAssets.id, id), eq(schema.infrastructureAssets.tenantId, tenantId)))
      .returning({ id: schema.infrastructureAssets.id, code: schema.infrastructureAssets.code });
    if (!rows[0]) return reply.code(404).send({ error: "Asset not found" });
    await recordAudit(app.db, { tenantId, actorType: "OPERATOR", actorId: request.auth!.user.id, actorName: request.auth!.user.name, action: "ASSET_ARCHIVED", detail: `Asset ${rows[0].code} archived` });
    return { ok: true };
  });

  app.post("/api/assets/import", async (request, reply) => {
    if (!requireRole(request, reply, "OPERATOR")) return;
    const tenantId = tenantScope(request);
    const { csv } = request.body as { csv?: string };
    if (!csv) return reply.code(400).send({ error: "csv field required" });
    const [headerLine, ...lines] = csv.split(/\r?\n/).filter(Boolean);
    const headers = (headerLine ?? "").split(",").map((h) => h.trim().replace(/^"|"$/g, ""));
    const created: string[] = [];
    const skipped: string[] = [];
    for (const line of lines) {
      const cells = line.match(/("([^"]|"")*"|[^,]*)(,|$)/g)?.map((c) => c.replace(/,$/, "").replace(/^"|"$/g, "").replace(/""/g, '"')) ?? [];
      const row: Record<string, string> = {};
      headers.forEach((h, i) => (row[h] = cells[i] ?? ""));
      const parsed = AssetInputSchema.safeParse({
        code: row.code,
        name: row.name,
        category: row.category,
        locationName: row.location_name ?? row.locationName,
        landmark: row.landmark ?? "",
        description: row.description ?? "",
        lat: row.lat ? Number(row.lat) : null,
        lng: row.lng ? Number(row.lng) : null,
      });
      if (!parsed.success) {
        skipped.push(`${row.code ?? "?"}: invalid row`);
        continue;
      }
      try {
        await app.db.insert(schema.infrastructureAssets).values({
          tenantId,
          code: parsed.data.code,
          name: parsed.data.name,
          category: parsed.data.category,
          description: parsed.data.description,
          locationName: parsed.data.locationName,
          landmark: parsed.data.landmark,
          lat: parsed.data.lat ?? null,
          lng: parsed.data.lng ?? null,
          condition: parsed.data.condition ?? "UNKNOWN",
        });
        created.push(parsed.data.code);
      } catch {
        skipped.push(`${row.code}: duplicate code`);
      }
    }
    await recordAudit(app.db, { tenantId, actorType: "OPERATOR", actorId: request.auth!.user.id, actorName: request.auth!.user.name, action: "ASSETS_IMPORTED", detail: `${created.length} imported, ${skipped.length} skipped` });
    return { created: created.length, skipped };
  });

  app.get("/api/teams", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const teams = await app.db.select().from(schema.teams).where(eq(schema.teams.tenantId, tenantId));
    const loads = await app.db
      .select({ teamId: schema.assignments.teamId, n: sql<number>`count(*)::int` })
      .from(schema.assignments)
      .where(and(eq(schema.assignments.tenantId, tenantId), sql`${schema.assignments.status} NOT IN ('CANCELLED','REJECTED','VERIFIED','EXPIRED')`))
      .groupBy(schema.assignments.teamId);
    const loadMap = new Map(loads.map((l) => [l.teamId, l.n]));
    return {
      teams: teams.map((t) => ({
        id: t.id,
        name: t.name,
        specialisations: t.specialisations,
        coverageArea: t.coverageArea,
        status: t.status,
        activeAssignments: loadMap.get(t.id) ?? 0,
      })),
    };
  });

  app.post("/api/teams", async (request, reply) => {
    if (!requireRole(request, reply, "ADMIN")) return;
    const tenantId = tenantScope(request);
    const body = request.body as { name?: string; specialisations?: string[]; coverageArea?: string };
    if (!body.name || !body.specialisations?.length) return reply.code(400).send({ error: "name and specialisations required" });
    const rows = await app.db
      .insert(schema.teams)
      .values({ tenantId, name: body.name, specialisations: body.specialisations, coverageArea: body.coverageArea ?? "", status: "AVAILABLE" })
      .returning();
    await recordAudit(app.db, { tenantId, actorType: "OPERATOR", actorId: request.auth!.user.id, actorName: request.auth!.user.name, action: "TEAM_CREATED", detail: `Team ${body.name}` });
    return reply.code(201).send({ team: rows[0] });
  });

  app.get("/api/audit", async (request, reply) => {
    if (!requireRole(request, reply, "REVIEWER")) return;
    const tenantId = tenantScope(request);
    const rows = await app.db
      .select()
      .from(schema.auditEvents)
      .where(eq(schema.auditEvents.tenantId, tenantId))
      .orderBy(desc(schema.auditEvents.createdAt))
      .limit(200);
    return { events: rows.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })) };
  });

  app.get("/api/phone-numbers", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const rows = await app.db.select().from(schema.phoneNumbers).where(eq(schema.phoneNumbers.tenantId, tenantId));
    return { numbers: rows };
  });

  app.post("/api/phone-numbers", async (request, reply) => {
    if (!requireRole(request, reply, "ADMIN")) return;
    const tenantId = tenantScope(request);
    const { e164, label } = request.body as { e164?: string; label?: string };
    if (!e164 || !/^\+[1-9]\d{6,15}$/.test(e164)) return reply.code(400).send({ error: "E.164 number required, e.g. +15551234567" });
    const rows = await app.db
      .insert(schema.phoneNumbers)
      .values({ tenantId, e164, label: label ?? "" })
      .onConflictDoNothing()
      .returning();
    if (!rows[0]) return reply.code(409).send({ error: "Number already registered" });
    await recordAudit(app.db, { tenantId, actorType: "OPERATOR", actorId: request.auth!.user.id, actorName: request.auth!.user.name, action: "PHONE_NUMBER_ADDED", detail: e164 });
    return reply.code(201).send({ number: rows[0] });
  });

  app.get("/api/members", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const rows = await app.db
      .select({ id: schema.users.id, name: schema.users.name, email: schema.users.email, role: schema.tenantMemberships.role })
      .from(schema.tenantMemberships)
      .innerJoin(schema.users, eq(schema.users.id, schema.tenantMemberships.userId))
      .where(eq(schema.tenantMemberships.tenantId, tenantId));
    return { members: rows };
  });

  app.patch("/api/members/:id/role", async (request, reply) => {
    if (!requireRole(request, reply, "ADMIN")) return;
    const tenantId = tenantScope(request);
    const { id } = request.params as { id: string };
    const { role } = request.body as { role?: string };
    const valid = ["ADMIN", "OPERATOR", "REVIEWER", "FIELD", "VIEWER"];
    if (!role || !valid.includes(role)) return reply.code(400).send({ error: `role must be one of ${valid.join(", ")}` });
    const rows = await app.db
      .update(schema.tenantMemberships)
      .set({ role })
      .where(and(eq(schema.tenantMemberships.tenantId, tenantId), eq(schema.tenantMemberships.userId, id)))
      .returning({ userId: schema.tenantMemberships.userId, role: schema.tenantMemberships.role });
    if (!rows[0]) return reply.code(404).send({ error: "Member not found" });
    await recordAudit(app.db, { tenantId, actorType: "OPERATOR", actorId: request.auth!.user.id, actorName: request.auth!.user.name, action: "MEMBER_ROLE_CHANGED", detail: `${rows[0].userId} → ${role}` });
    return { member: rows[0] };
  });

  app.get("/api/tenant", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const rows = await app.db.select().from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1);
    const settings = await app.db.select().from(schema.tenantSettings).where(eq(schema.tenantSettings.tenantId, tenantId));
    return { tenant: rows[0], settings: Object.fromEntries(settings.map((s) => [s.key, s.value])) };
  });

  app.put("/api/tenant/settings", async (request, reply) => {
    if (!requireRole(request, reply, "ADMIN")) return;
    const tenantId = tenantScope(request);
    const body = request.body as Record<string, unknown>;
    const allowed = ["retentionDays", "smsPolicy", "autoLinkPolicy", "severityRules", "workflowPolicy", "name"];
    for (const [key, value] of Object.entries(body)) {
      if (!allowed.includes(key)) continue;
      await app.db
        .insert(schema.tenantSettings)
        .values({ tenantId, key, value })
        .onConflictDoUpdate({ target: [schema.tenantSettings.tenantId, schema.tenantSettings.key], set: { value, updatedAt: new Date() } });
    }
    await recordAudit(app.db, { tenantId, actorType: "OPERATOR", actorId: request.auth!.user.id, actorName: request.auth!.user.name, action: "SETTINGS_UPDATED", detail: Object.keys(body).join(", ") });
    return { ok: true };
  });

  app.get("/api/demo/scenarios", async (request, reply) => {
    if (!requireAuth(request, reply)) return;
    const tenantId = tenantScope(request);
    const rows = await app.db.select().from(schema.demoScenarios).where(eq(schema.demoScenarios.tenantId, tenantId));
    return { scenarios: rows };
  });

  app.get("/api/integration-logs", async (request, reply) => {
    if (!requireRole(request, reply, "REVIEWER")) return;
    const tenantId = tenantScope(request);
    const rows = await app.db
      .select()
      .from(schema.auditEvents)
      .where(and(eq(schema.auditEvents.tenantId, tenantId), inArray(schema.auditEvents.action, ["DISPATCH_APPROVED", "DISPATCH_REJECTED", "NOTIFICATION_SENT", "NOTIFICATION_FAILED", "INTEGRATION_CHECK"])))
      .orderBy(desc(schema.auditEvents.createdAt))
      .limit(100);
    return { logs: rows.map((e) => ({ ...e, createdAt: e.createdAt.toISOString() })) };
  });
}
