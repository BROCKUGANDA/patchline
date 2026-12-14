import type { FastifyInstance } from "fastify";
import { and, eq } from "drizzle-orm";
import { schema } from "@patchline/database";
import { requireAuth, requireRole, tenantScope } from "../auth.ts";
import { recordAudit } from "../audit.ts";

const E164 = /^\+[1-9]\d{6,15}$/;

/**
 * Privacy / DSAR endpoints (T-107):
 * - GET  /api/privacy/export        tenant data export (ADMIN/REVIEWER)
 * - POST /api/privacy/erase-caller  erase/anonymise a caller's phone data (ADMIN)
 */
export async function privacyRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/privacy/export", async (request, reply) => {
    if (!requireRole(request, reply, "REVIEWER")) return;
    const tenantId = tenantScope(request);
    const [tenantRows, incidents, reports, consents, notifications, audit] = await Promise.all([
      app.db.select().from(schema.tenants).where(eq(schema.tenants.id, tenantId)).limit(1),
      app.db.select().from(schema.incidents).where(eq(schema.incidents.tenantId, tenantId)),
      app.db.select().from(schema.incidentReports).where(eq(schema.incidentReports.tenantId, tenantId)),
      app.db.select().from(schema.notificationConsents).where(eq(schema.notificationConsents.tenantId, tenantId)),
      app.db.select().from(schema.notifications).where(eq(schema.notifications.tenantId, tenantId)),
      app.db.select().from(schema.auditEvents).where(eq(schema.auditEvents.tenantId, tenantId)),
    ]);
    await recordAudit(app.db, {
      tenantId,
      actorType: "OPERATOR",
      actorId: request.auth!.user.id,
      actorName: request.auth!.user.name,
      action: "PRIVACY_EXPORT",
      detail: "Tenant data export generated",
    });
    reply.header("Content-Disposition", 'attachment; filename="patchline-export.json"');
    return {
      exportedAt: new Date().toISOString(),
      tenant: tenantRows[0] ?? null,
      incidents,
      reports,
      consents,
      notifications,
      auditEvents: audit,
    };
  });

  app.post("/api/privacy/erase-caller", async (request, reply) => {
    if (!requireRole(request, reply, "ADMIN")) return;
    const tenantId = tenantScope(request);
    const body = (request.body ?? {}) as { phone?: string };
    const phone = typeof body.phone === "string" ? body.phone.trim() : "";
    if (!E164.test(phone)) return reply.code(400).send({ error: "phone must be E.164, e.g. +15551234567" });

    const anonymisedReports = await app.db
      .update(schema.incidentReports)
      .set({ callerPhone: null, callerName: null })
      .where(and(eq(schema.incidentReports.tenantId, tenantId), eq(schema.incidentReports.callerPhone, phone)))
      .returning({ id: schema.incidentReports.id });

    const deletedConsents = await app.db
      .delete(schema.notificationConsents)
      .where(and(eq(schema.notificationConsents.tenantId, tenantId), eq(schema.notificationConsents.phone, phone)))
      .returning({ id: schema.notificationConsents.id });

    const deletedNotifications = await app.db
      .delete(schema.notifications)
      .where(and(eq(schema.notifications.tenantId, tenantId), eq(schema.notifications.toPhone, phone)))
      .returning({ id: schema.notifications.id });

    await app.db
      .update(schema.calls)
      .set({ fromNumber: null, toNumber: phone.replace(/[0-9]/g, "0") })
      .where(and(eq(schema.calls.tenantId, tenantId), eq(schema.calls.fromNumber, phone)));

    await recordAudit(app.db, {
      tenantId,
      actorType: "OPERATOR",
      actorId: request.auth!.user.id,
      actorName: request.auth!.user.name,
      action: "PRIVACY_ERASE_CALLER",
      detail: `Anonymised ${anonymisedReports.length} report(s), ${deletedConsents.length} consent(s), ${deletedNotifications.length} notification(s) for caller •••${phone.slice(-4)}`,
    });
    return {
      ok: true,
      anonymisedReports: anonymisedReports.length,
      deletedConsents: deletedConsents.length,
      deletedNotifications: deletedNotifications.length,
    };
  });
}
