import { and, desc, eq, lte, sql } from "drizzle-orm";
import { schema, type Db } from "@patchline/database";

/**
 * Durable DB-backed job queue (T-049). Jobs survive restarts; claiming uses a
 * guarded UPDATE so multiple workers cannot double-run a job. Jobs that
 * exhaust attempts land in DEAD (dead-letter) for operator inspection.
 * A Redis/BullMQ adapter can replace this later behind the same enqueue API.
 */
export type JobType = "notification.retry" | "notification.sweep" | "maintenance.ping";

export interface EnqueueInput {
  type: JobType;
  payload?: Record<string, unknown>;
  tenantId?: string | null;
  runAt?: Date;
  maxAttempts?: number;
  idempotencyKey?: string | null;
}

export async function enqueueJob(db: Db, input: EnqueueInput): Promise<{ id: string; enqueued: boolean }> {
  const rows = await db
    .insert(schema.jobs)
    .values({
      tenantId: input.tenantId ?? null,
      type: input.type,
      payload: input.payload ?? {},
      runAt: input.runAt ?? new Date(),
      maxAttempts: input.maxAttempts ?? 5,
      idempotencyKey: input.idempotencyKey ?? null,
    })
    .onConflictDoNothing()
    .returning({ id: schema.jobs.id });
  if (rows[0]) return { id: rows[0].id, enqueued: true };
  if (input.idempotencyKey) {
    const existing = await db.select({ id: schema.jobs.id }).from(schema.jobs).where(eq(schema.jobs.idempotencyKey, input.idempotencyKey)).limit(1);
    if (existing[0]) return { id: existing[0].id, enqueued: false };
  }
  return { id: "", enqueued: false };
}

export type JobHandler = (job: { id: string; type: string; payload: Record<string, unknown>; tenantId: string | null; attempts: number }) => Promise<void>;

const backoffMs = (attempts: number) => Math.min(5 * 60_000, 1000 * 2 ** attempts);

/** Claims and runs due jobs. Returns the number completed in this pass. */
export async function drainJobs(db: Db, handlers: Partial<Record<JobType, JobHandler>>, limit = 20): Promise<number> {
  const now = new Date();
  const due = await db
    .select()
    .from(schema.jobs)
    .where(and(eq(schema.jobs.status, "QUEUED"), lte(schema.jobs.runAt, now)))
    .orderBy(schema.jobs.runAt)
    .limit(limit);
  let completed = 0;
  for (const job of due) {
    const claim = await db
      .update(schema.jobs)
      .set({ status: "RUNNING", lockedAt: now, updatedAt: now })
      .where(and(eq(schema.jobs.id, job.id), eq(schema.jobs.status, "QUEUED")))
      .returning({ id: schema.jobs.id });
    if (!claim[0]) continue; // another worker claimed it
    const handler = handlers[job.type as JobType];
    try {
      if (!handler) throw new Error(`No handler registered for job type ${job.type}`);
      await handler({ id: job.id, type: job.type, payload: job.payload, tenantId: job.tenantId, attempts: job.attempts });
      await db.update(schema.jobs).set({ status: "COMPLETED", updatedAt: new Date() }).where(eq(schema.jobs.id, job.id));
      completed += 1;
    } catch (err) {
      const attempts = job.attempts + 1;
      const dead = attempts >= job.maxAttempts;
      await db
        .update(schema.jobs)
        .set({
          status: dead ? "DEAD" : "QUEUED",
          attempts,
          lastError: (err as Error).message,
          runAt: new Date(Date.now() + backoffMs(attempts)),
          lockedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(schema.jobs.id, job.id));
    }
  }
  return completed;
}

export async function listJobs(db: Db, tenantId: string | null, limit = 50) {
  const rows = await db
    .select()
    .from(schema.jobs)
    .where(tenantId ? eq(schema.jobs.tenantId, tenantId) : sql`true`)
    .orderBy(desc(schema.jobs.createdAt))
    .limit(limit);
  return rows;
}

/**
 * Starts the in-process worker loop. Returns a stop function.
 * The loop is intentionally simple for the single-host v1 topology; the
 * guarded claim in drainJobs keeps it correct if replicas are added.
 */
export function startJobWorker(db: Db, handlers: Partial<Record<JobType, JobHandler>>, intervalMs = 5000): () => void {
  let stopped = false;
  const tick = async () => {
    if (stopped) return;
    try {
      await drainJobs(db, handlers);
    } catch {
      // Worker must never crash the API; failures surface via job rows/logs.
    }
  };
  const timer = setInterval(tick, intervalMs);
  timer.unref?.();
  void tick();
  return () => {
    stopped = true;
    clearInterval(timer);
  };
}
