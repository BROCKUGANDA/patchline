import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { closeDb, getDbHandle, migrate, schema, type Db } from "@patchline/database";
import { EventBus } from "../../apps/api/src/events.ts";
import {
  handleStatusCallback,
  queueNotification,
  retryFailedNotifications,
  type NotificationContext,
} from "../../apps/api/src/services/notifications.ts";

process.env.PGLITE_DIR = ":memory:";
process.env.DATABASE_URL = "";
process.env.DEMO_MODE = "true";

let db: Db;
let tenantId = "";
let acceptsSms = true;

function fakeProvider() {
  return {
    sendSms: async () => {
      if (!acceptsSms) throw new Error("provider down");
      return { accepted: true, providerSid: `SM${Math.random().toString(36).slice(2, 10)}` };
    },
  } as never;
}

function ctx(): NotificationContext {
  return {
    db,
    provider: fakeProvider(),
    bus: new EventBus() as never,
    tenantId,
    tenantName: "Notify Org",
    baseUrl: "http://localhost:3100",
  };
}

beforeAll(async () => {
  const handle = await getDbHandle();
  db = handle.db;
  await migrate();
  const slug = `notify-${Date.now()}`;
  const tenants = await db.insert(schema.tenants).values({ slug, name: "Notify Org" }).returning();
  tenantId = tenants[0]!.id;
}, 120_000);

afterAll(async () => {
  await closeDb();
});

describe("notifications service", () => {
  it("suppresses SMS without consent", async () => {
    const res = await queueNotification(ctx(), {
      incidentId: null,
      kind: "INCIDENT_RECEIVED",
      toPhone: "+15550100001",
      body: "hi",
      idempotencyKey: `no-consent-${Date.now()}`,
    });
    expect(res.status).toBe("SUPPRESSED");
  });

  it("sends with consent, dedupes by idempotency key, and retries failures", async () => {
    await db.insert(schema.notificationConsents).values({
      tenantId,
      phone: "+15550100002",
      consented: true,
      source: "VOICE",
    });
    acceptsSms = true;
    const key = `send-${Date.now()}`;
    const first = await queueNotification(ctx(), {
      incidentId: null,
      kind: "INCIDENT_RECEIVED",
      toPhone: "+15550100002",
      body: "hello",
      idempotencyKey: key,
    });
    expect(first.status).toBe("SENT");
    const dupe = await queueNotification(ctx(), {
      incidentId: null,
      kind: "INCIDENT_RECEIVED",
      toPhone: "+15550100002",
      body: "hello",
      idempotencyKey: key,
    });
    expect(dupe.id).toBe(first.id);

    acceptsSms = false;
    const failed = await queueNotification(ctx(), {
      incidentId: null,
      kind: "INCIDENT_RECEIVED",
      toPhone: "+15550100002",
      body: "will fail",
      idempotencyKey: `fail-${Date.now()}`,
    });
    expect(failed.status).toBe("FAILED");
    // Backdate updatedAt so exponential backoff has elapsed.
    await db
      .update(schema.notifications)
      .set({ updatedAt: new Date(Date.now() - 10 * 60_000) })
      .where(eq(schema.notifications.id, failed.id));
    acceptsSms = true;
    const retried = await retryFailedNotifications(ctx(), 3);
    expect(retried).toBeGreaterThanOrEqual(1);
  });

  it("records status callbacks once (idempotent)", async () => {
    acceptsSms = true;
    const sent = await queueNotification(ctx(), {
      incidentId: null,
      kind: "INCIDENT_RECEIVED",
      toPhone: "+15550100002",
      body: "track me",
      idempotencyKey: `cb-${Date.now()}`,
    });
    expect(sent.providerSid).toBeTruthy();
    const payload = { MessageSid: sent.providerSid!, MessageStatus: "delivered" };
    const first = await handleStatusCallback(ctx(), payload);
    expect(first.updated).toBe(true);
    const second = await handleStatusCallback(ctx(), payload);
    expect(second.updated).toBe(true);
    const events = await db
      .select()
      .from(schema.notificationDeliveryEvents)
      .where(eq(schema.notificationDeliveryEvents.providerSid, sent.providerSid!));
    expect(events).toHaveLength(1);
  });
});
