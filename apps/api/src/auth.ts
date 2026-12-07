import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { and, eq, gt } from "drizzle-orm";
import type { SessionUser, TenantRole } from "@patchline/contracts";
import { schema, type Db } from "@patchline/database";
import { sha256 } from "@patchline/security";
import type { EventBus } from "./events.ts";

export const SESSION_COOKIE = "patchline_session";

export interface AuthContext {
  user: SessionUser & { sessionId: string };
}

import type { WorkOrderAdapter } from "@patchline/integrations";

declare module "fastify" {
  interface FastifyRequest {
    auth: AuthContext | null;
    tenantId: string | null;
    db: Db;
    eventBus: EventBus;
  }
  interface FastifyInstance {
    db: Db;
    eventBus: EventBus;
    workOrderAdapter: WorkOrderAdapter;
  }
}

export async function resolveSession(db: Db, token: string | undefined): Promise<AuthContext | null> {
  if (!token) return null;
  const tokenHash = sha256(token);
  const rows = await db
    .select({
      sessionId: schema.authSessions.id,
      userId: schema.users.id,
      email: schema.users.email,
      name: schema.users.name,
      tenantId: schema.tenants.id,
      tenantName: schema.tenants.name,
      role: schema.tenantMemberships.role,
    })
    .from(schema.authSessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.authSessions.userId))
    .innerJoin(schema.tenantMemberships, eq(schema.tenantMemberships.userId, schema.users.id))
    .innerJoin(schema.tenants, eq(schema.tenants.id, schema.tenantMemberships.tenantId))
    .where(and(eq(schema.authSessions.tokenHash, tokenHash), gt(schema.authSessions.expiresAt, new Date())))
    .limit(1);
  const row = rows[0];
  if (!row) return null;
  return {
    user: {
      id: row.userId,
      email: row.email,
      name: row.name,
      tenantId: row.tenantId,
      tenantName: row.tenantName,
      role: row.role as TenantRole,
      sessionId: row.sessionId,
    },
  };
}

export function requireAuth(request: FastifyRequest, reply: FastifyReply): AuthContext | null {
  if (!request.auth) {
    reply.code(401).send({ error: "Authentication required", code: "UNAUTHENTICATED" });
    return null;
  }
  return request.auth;
}

const ROLE_RANK: Record<TenantRole, number> = { VIEWER: 1, FIELD: 2, OPERATOR: 3, REVIEWER: 4, ADMIN: 5 };

export function hasRole(role: TenantRole, min: TenantRole): boolean {
  return ROLE_RANK[role] >= ROLE_RANK[min];
}

export function requireRole(request: FastifyRequest, reply: FastifyReply, min: TenantRole): AuthContext | null {
  const auth = requireAuth(request, reply);
  if (!auth) return null;
  if (!hasRole(auth.user.role, min)) {
    reply.code(403).send({ error: `Requires ${min} role or higher`, code: "FORBIDDEN" });
    return null;
  }
  return auth;
}

/** Tenant isolation helper: every query must be constrained by request.tenantId. */
export function tenantScope(request: FastifyRequest): string {
  if (!request.tenantId) throw new Error("No tenant resolved for request");
  return request.tenantId;
}

export function canManageDispatch(role: TenantRole): boolean {
  return role === "ADMIN" || role === "REVIEWER" || role === "OPERATOR";
}

export function canVerify(role: TenantRole): boolean {
  return role === "ADMIN" || role === "REVIEWER";
}

export function canAdminister(role: TenantRole): boolean {
  return role === "ADMIN";
}

export type ApiPlugin = (app: FastifyInstance) => Promise<void> | void;
