import { schema, type Db } from "@patchline/database";

export interface AuditInput {
  tenantId: string;
  incidentId?: string | null;
  actorType: "AGENT" | "OPERATOR" | "FIELD" | "SYSTEM" | "CALLER";
  actorId?: string | null;
  actorName: string;
  action: string;
  fromStatus?: string | null;
  toStatus?: string | null;
  detail?: string;
  metadata?: Record<string, unknown>;
}

/**
 * Append-only operational audit trail. Rows are never updated or deleted;
 * the database exposes no UPDATE/DELETE path for this table.
 */
export async function recordAudit(db: Db, input: AuditInput): Promise<string> {
  const rows = await db
    .insert(schema.auditEvents)
    .values({
      tenantId: input.tenantId,
      incidentId: input.incidentId ?? null,
      actorType: input.actorType,
      actorId: input.actorId ?? null,
      actorName: input.actorName,
      action: input.action,
      fromStatus: input.fromStatus ?? null,
      toStatus: input.toStatus ?? null,
      detail: input.detail ?? "",
      metadata: input.metadata ?? {},
    })
    .returning({ id: schema.auditEvents.id });
  return rows[0]!.id;
}

/** Durable stream of tenant events for the SSE channel and replay. */
export async function publishDurable(
  db: Db,
  tenantId: string,
  type: string,
  payload: Record<string, unknown>,
): Promise<number> {
  const rows = await db
    .insert(schema.eventStream)
    .values({ tenantId, type, payload })
    .returning({ id: schema.eventStream.id });
  return rows[0]!.id;
}
