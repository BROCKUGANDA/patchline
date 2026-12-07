import type { FastifyInstance } from "fastify";
import { and, eq } from "drizzle-orm";
import { LoginSchema, RegisterSchema } from "@patchline/contracts";
import { schema } from "@patchline/database";
import { hashPassword, newOpaqueToken, sha256, verifyPassword } from "@patchline/security";
import { config } from "../config.ts";
import { resolveSession, SESSION_COOKIE } from "../auth.ts";
import { recordAudit } from "../audit.ts";

function slugify(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 48) || "org";
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  const cfg = config();

  app.post("/api/auth/register", async (request, reply) => {
    const parsed = RegisterSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid input", details: parsed.error.flatten() });
    const { email, password, name, tenantName } = parsed.data;
    const existing = await app.db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email.toLowerCase())).limit(1);
    if (existing.length) return reply.code(409).send({ error: "An account with that email already exists" });
    const passwordHash = await hashPassword(password);
    const tenantRows = await app.db
      .insert(schema.tenants)
      .values({ slug: `${slugify(tenantName)}-${Math.random().toString(36).slice(2, 6)}`, name: tenantName })
      .returning();
    const tenant = tenantRows[0]!;
    const userRows = await app.db.insert(schema.users).values({ email: email.toLowerCase(), name, passwordHash }).returning();
    const user = userRows[0]!;
    await app.db.insert(schema.tenantMemberships).values({ tenantId: tenant.id, userId: user.id, role: "ADMIN" });
    await recordAudit(app.db, { tenantId: tenant.id, actorType: "OPERATOR", actorId: user.id, actorName: name, action: "TENANT_CREATED", detail: `Organisation ${tenantName} created` });
    return issueSession(app, reply, user.id, cfg.sessionTtlHours);
  });

  app.post("/api/auth/login", async (request, reply) => {
    const parsed = LoginSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid input" });
    const rows = await app.db.select().from(schema.users).where(eq(schema.users.email, parsed.data.email.toLowerCase())).limit(1);
    const user = rows[0];
    const ok = user ? await verifyPassword(parsed.data.password, user.passwordHash) : false;
    if (!user || !ok) return reply.code(401).send({ error: "Invalid email or password" });
    return issueSession(app, reply, user.id, cfg.sessionTtlHours);
  });

  app.post("/api/auth/logout", async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    if (token) await app.db.delete(schema.authSessions).where(eq(schema.authSessions.tokenHash, sha256(token)));
    reply.clearCookie(SESSION_COOKIE, { path: "/" });
    return { ok: true };
  });

  app.get("/api/auth/me", async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];
    const ctx = await resolveSession(app.db, token);
    if (!ctx) return reply.code(401).send({ error: "Not authenticated" });
    return { user: { id: ctx.user.id, email: ctx.user.email, name: ctx.user.name, tenantId: ctx.user.tenantId, tenantName: ctx.user.tenantName, role: ctx.user.role } };
  });

  app.get("/api/auth/demo-accounts", async () => {
    if (!cfg.demoMode) return { accounts: [] };
    return {
      accounts: [
        { role: "ADMIN", email: "admin@patchline.demo", name: "Ada Operator" },
        { role: "REVIEWER", email: "reviewer@patchline.demo", name: "Ravi Reviewer" },
        { role: "FIELD", email: "field@patchline.demo", name: "Femi Field" },
      ],
      note: "Demo accounts are seeded by `npm run db:seed`. Password: patchline-demo",
    };
  });
}

async function issueSession(app: FastifyInstance, reply: { setCookie: (n: string, v: string, o: Record<string, unknown>) => unknown }, userId: string, ttlHours: number) {
  const cfg = config();
  const token = newOpaqueToken("pls");
  await app.db.insert(schema.authSessions).values({
    userId,
    tokenHash: sha256(token),
    expiresAt: new Date(Date.now() + ttlHours * 3_600_000),
  });
  reply.setCookie(SESSION_COOKIE, token, {
    path: "/",
    httpOnly: true,
    sameSite: "lax",
    secure: cfg.cookieSecure,
    maxAge: ttlHours * 3600,
  });
  const rows = await app.db
    .select({ role: schema.tenantMemberships.role, tenantId: schema.tenants.id, tenantName: schema.tenants.name, name: schema.users.name, email: schema.users.email })
    .from(schema.tenantMemberships)
    .innerJoin(schema.tenants, eq(schema.tenants.id, schema.tenantMemberships.tenantId))
    .innerJoin(schema.users, eq(schema.users.id, schema.tenantMemberships.userId))
    .where(and(eq(schema.tenantMemberships.userId, userId)))
    .limit(1);
  const row = rows[0];
  return { ok: true, user: row ? { id: userId, name: row.name, email: row.email, role: row.role, tenantId: row.tenantId, tenantName: row.tenantName } : { id: userId } };
}
