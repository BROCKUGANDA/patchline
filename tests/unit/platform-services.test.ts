import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { closeDb, getDbHandle, migrate } from "@patchline/database";
import { TtlCache } from "../../apps/api/src/services/cache.ts";
import { drainJobs, enqueueJob } from "../../apps/api/src/services/jobs.ts";

process.env.PGLITE_DIR = ":memory:";
process.env.DATABASE_URL = "";

describe("TtlCache", () => {
  it("stores, expires and invalidates by prefix", async () => {
    const cache = new TtlCache(10);
    cache.set("a:1", 42, 60_000);
    cache.set("a:2", 43, 60_000);
    cache.set("b:1", 44, 60_000);
    expect(cache.get<number>("a:1")).toBe(42);
    expect(cache.invalidate("a")).toBe(2);
    expect(cache.get("a:1")).toBeUndefined();
    expect(cache.get<number>("b:1")).toBe(44);

    cache.set("short", 1, 1);
    await new Promise((r) => setTimeout(r, 5));
    expect(cache.get("short")).toBeUndefined();
  });

  it("getOrSet computes once per key", async () => {
    const cache = new TtlCache();
    let calls = 0;
    const compute = async () => {
      calls += 1;
      return calls;
    };
    expect(await cache.getOrSet("k", 60_000, compute)).toBe(1);
    expect(await cache.getOrSet("k", 60_000, compute)).toBe(1);
    expect(calls).toBe(1);
  });
});

describe("job queue", () => {
  beforeAll(async () => {
    await getDbHandle();
    await migrate();
  }, 120_000);

  afterAll(async () => {
    await closeDb();
  });

  it("enqueues, drains once, and dedupes by idempotency key", async () => {
    const { getDb } = await import("@patchline/database");
    const db = await getDb();
    const first = await enqueueJob(db, { type: "maintenance.ping", idempotencyKey: "test-ping-1" });
    expect(first.enqueued).toBe(true);
    const dupe = await enqueueJob(db, { type: "maintenance.ping", idempotencyKey: "test-ping-1" });
    expect(dupe.enqueued).toBe(false);
    expect(dupe.id).toBe(first.id);

    let ran = 0;
    const done = await drainJobs(db, {
      "maintenance.ping": async () => {
        ran += 1;
      },
    });
    expect(done).toBeGreaterThanOrEqual(1);
    expect(ran).toBe(1);

    // Second drain: job already completed, handler must not run again.
    const again = await drainJobs(db, {
      "maintenance.ping": async () => {
        ran += 1;
      },
    });
    expect(again).toBe(0);
    expect(ran).toBe(1);
  });

  it("dead-letters after maxAttempts", async () => {
    const { getDb } = await import("@patchline/database");
    const db = await getDb();
    const enq = await enqueueJob(db, { type: "maintenance.ping", maxAttempts: 1, idempotencyKey: "test-ping-dead" });
    expect(enq.enqueued).toBe(true);
    const done = await drainJobs(db, {
      "maintenance.ping": async () => {
        throw new Error("boom");
      },
    });
    expect(done).toBe(0);
    const { schema } = await import("@patchline/database");
    const { eq } = await import("drizzle-orm");
    const rows = await db.select().from(schema.jobs).where(eq(schema.jobs.id, enq.id)).limit(1);
    expect(rows[0]!.status).toBe("DEAD");
    expect(rows[0]!.lastError).toContain("boom");
  });
});
