import { and, desc, eq, sql } from "drizzle-orm";
import type { NotificationKind } from "@patchline/contracts";
import { schema, type Db } from "@patchline/database";
import type { NotificationProvider } from "@patchline/integrations";
import { maskPhone } from "@patchline/security";
import type { EventBus } from "../events.ts";

export interface NotificationContext {
  db: Db;
  provider: NotificationProvider;
  bus: EventBus;
  tenantId: string;
  tenantName: string;
  baseUrl: string;
}

export const TEMPLATES: Record<NotificationKind, (v: { reference: string; tenant: string; baseUrl: string; extra?: string }) => string> = {
  INCIDENT_RECEIVED: (v) => `${v.tenant}: we received your report. We'll follow up shortly.`,
  INCIDENT_REFERENCE: (v) =>
    `${v.tenant}: your report is recorded as ${v.reference}. Track it at ${v.baseUrl}/incidents/${v.reference}. Reply STOP to opt out.`,
  INCIDENT_ASSIGNED: (v) => `${v.tenant}: ${v.reference} has been assigned to a response team.`,
  WORK_STARTED: (v) => `${v.tenant}: work has started on ${v.reference}.`,
  ADDITIONAL_INFO_REQUESTED: (v) => `${v.tenant}: we need more information about ${v.reference}. ${v.extra ?? ""}`.trim(),
  AWAITING_VERIFICATION: (v) => `${v.tenant}: field work on ${v.reference} is complete and awaiting verification.`,
  VERIFIED_RESOLVED: (v) => `${v.tenant}: ${v.reference} has been verified as resolved.`,
  INCIDENT_REOPENED: (v) => `${v.tenant}: ${v.reference} has been reopened after new evidence.`,
};

/**
 * Queues a notification with an idempotency key, sends it through the provider
 * and records the delivery outcome. Failures stay visible (status FAILED) and
 * are retried with bounded backoff by retryFailedNotifications.
 */
export async function queueNotification(
  ctx: NotificationContext,
  input: {
    incidentId: string | null;
    kind: NotificationKind;
    toPhone: string;
    body: string;
    idempotencyKey: string;
  },
): Promise<{ id: string; status: string; providerSid: string | null; error?: string }> {
  const consent = await ctx.db
    .select()
    .from(schema.notificationConsents)
    .where(and(eq(schema.notificationConsents.tenantId, ctx.tenantId), eq(schema.notificationConsents.phone, input.toPhone)))
    .limit(1);
  const c = consent[0];
  if (!c?.consented || c.optedOut) {
    return { id: "", status: "SUPPRESSED", providerSid: null, error: "No SMS consent on record" };
  }
  const existing = await ctx.db
    .select()
    .from(schema.notifications)
    .where(eq(schema.notifications.idempotencyKey, input.idempotencyKey))
    .limit(1);
  if (existing[0]) return { id: existing[0].id, status: existing[0].status, providerSid: existing[0].providerSid };

  const inserted = await ctx.db
    .insert(schema.notifications)
    .values({
      tenantId: ctx.tenantId,
      incidentId: input.incidentId,
      kind: input.kind,
      status: "QUEUED",
      toPhone: input.toPhone,
      body: input.body,
      idempotencyKey: input.idempotencyKey,
    })
    .returning({ id: schema.notifications.id });
  const id = inserted[0]!.id;

  try {
    const res = await ctx.provider.sendSms(input.toPhone, input.body, input.idempotencyKey);
    const status = res.accepted ? "SENT" : "FAILED";
    await ctx.db
      .update(schema.notifications)
      .set({
        status,
        providerSid: res.providerSid,
        attempts: sql`${schema.notifications.attempts} + 1`,
        lastError: res.accepted ? null : "Provider did not accept the message",
        updatedAt: new Date(),
      })
      .where(eq(schema.notifications.id, id));
    ctx.bus.publish(ctx.tenantId, "notification.updated", {
      id,
      status,
      kind: input.kind,
      to: maskPhone(input.toPhone),
    });
    return { id, status, providerSid: res.providerSid };
  } catch (err) {
    const message = (err as Error).message;
    await ctx.db
      .update(schema.notifications)
      .set({ status: "FAILED", attempts: sql`${schema.notifications.attempts} + 1`, lastError: message, updatedAt: new Date() })
      .where(eq(schema.notifications.id, id));
    ctx.bus.publish(ctx.tenantId, "notification.updated", { id, status: "FAILED", kind: input.kind, error: message });
    return { id, status: "FAILED", providerSid: null, error: message };
  }
}

/** Bounded retry: up to maxAttempts, exponential backoff enforced by caller scheduling. */
export async function retryFailedNotifications(ctx: NotificationContext, maxAttempts = 3): Promise<number> {
  const failed = await ctx.db
    .select()
    .from(schema.notifications)
    .where(
      and(
        eq(schema.notifications.tenantId, ctx.tenantId),
        eq(schema.notifications.status, "FAILED"),
        sql`${schema.notifications.attempts} < ${maxAttempts}`,
      ),
    )
    .orderBy(desc(schema.notifications.createdAt))
    .limit(20);
  let retried = 0;
  for (const n of failed) {
    const backoffMs = Math.min(60_000, 2 ** n.attempts * 1000);
    if (Date.now() - n.updatedAt.getTime() < backoffMs) continue;
    try {
      const res = await ctx.provider.sendSms(n.toPhone, n.body, n.idempotencyKey);
      await ctx.db
        .update(schema.notifications)
        .set({
          status: res.accepted ? "SENT" : "FAILED",
          providerSid: res.providerSid,
          attempts: n.attempts + 1,
          updatedAt: new Date(),
        })
        .where(eq(schema.notifications.id, n.id));
      retried += 1;
    } catch (err) {
      await ctx.db
        .update(schema.notifications)
        .set({ attempts: n.attempts + 1, lastError: (err as Error).message, updatedAt: new Date() })
        .where(eq(schema.notifications.id, n.id));
    }
  }
  return retried;
}

export async function handleStatusCallback(
  ctx: Pick<NotificationContext, "db" | "bus" | "tenantId">,
  payload: { MessageSid?: string; MessageStatus?: string; ErrorCode?: string },
): Promise<{ updated: boolean }> {
  const sid = payload.MessageSid;
  const status = payload.MessageStatus;
  if (!sid || !status) return { updated: false };
  const rows = await ctx.db
    .select()
    .from(schema.notifications)
    .where(eq(schema.notifications.providerSid, sid))
    .limit(1);
  const n = rows[0];
  if (!n) return { updated: false };
  const mapped: Record<string, string> = {
    queued: "QUEUED",
    sent: "SENT",
    delivered: "DELIVERED",
    failed: "FAILED",
    undelivered: "UNDELIVERED",
  };
  const next = mapped[status] ?? n.status;
  const terminalRank: Record<string, number> = { QUEUED: 0, SENT: 1, DELIVERED: 2, FAILED: 2, UNDELIVERED: 2 };
  if ((terminalRank[next] ?? 0) > (terminalRank[n.status] ?? 0)) {
    await ctx.db.update(schema.notifications).set({ status: next, updatedAt: new Date() }).where(eq(schema.notifications.id, n.id));
  }
  // Duplicate callbacks are safe: delivery events are recorded once per sid+status.
  const already = await ctx.db
    .select({ id: schema.notificationDeliveryEvents.id })
    .from(schema.notificationDeliveryEvents)
    .where(
      and(
        eq(schema.notificationDeliveryEvents.notificationId, n.id),
        eq(schema.notificationDeliveryEvents.providerStatus, status),
      ),
    )
    .limit(1);
  if (!already.length) {
    await ctx.db.insert(schema.notificationDeliveryEvents).values({
      notificationId: n.id,
      providerSid: sid,
      providerStatus: status,
      errorCode: payload.ErrorCode ?? null,
      raw: payload,
    });
  }
  ctx.bus.publish(ctx.tenantId, "notification.updated", { id: n.id, status: next });
  return { updated: true };
}
