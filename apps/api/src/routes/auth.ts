import type { FastifyInstance } from "fastify";
import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { LoginSchema, RegisterSchema } from "@patchline/contracts";
import { schema } from "@patchline/database";
import {
  hashPassword,
  newBackupCodes,
  newOpaqueToken,
  newTotpSecret,
  sha256,
  totpUri,
  verifyPassword,
  verifyTotp,
} from "@patchline/security";
import { config } from "../config.ts";
import { requireAuth, resolveSession, SESSION_COOKIE } from "../auth.ts";
import { recordAudit } from "../audit.ts";

const LOCKOUT_THRESHOLD = 5;
const LOCKOUT_MS = 15 * 60_000;
const MFA_CHALLENGE_TTL_MS = 5 * 60_000;
const RESET_TTL_MS = 60 * 60_000;

/** Case/space-insensitive backup-code fingerprint (stored as SHA-256 hash). */
function backupCodeHash(code: string): string {
  return sha256(code.toUpperCase().replace(/[^A-Z0-9]/g, ""));
}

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
    const email = parsed.data.email.toLowerCase();
    const rows = await app.db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
    const user = rows[0];
    if (!user) return reply.code(401).send({ error: "Invalid email or password" });
    const now = new Date();
    if (user.lockedUntil && user.lockedUntil > now) {
      return reply.code(423).send({ error: "Account temporarily locked due to repeated failed logins. Try again later.", code: "ACCOUNT_LOCKED" });
    }
    const ok = await verifyPassword(parsed.data.password, user.passwordHash);
    if (!ok) {
      const failures = (user.failedLoginCount ?? 0) + 1;
      await app.db
        .update(schema.users)
        .set({ failedLoginCount: failures, lockedUntil: failures >= LOCKOUT_THRESHOLD ? new Date(now.getTime() + LOCKOUT_MS) : user.lockedUntil })
        .where(eq(schema.users.id, user.id));
      return reply.code(401).send({ error: "Invalid email or password" });
    }
    await app.db.update(schema.users).set({ failedLoginCount: 0, lockedUntil: null }).where(eq(schema.users.id, user.id));
    if (user.mfaEnabled && user.mfaSecret) {
      const challengeToken = newOpaqueToken("mfac");
      await app.db.insert(schema.passwordResets).values({
        userId: user.id,
        tokenHash: sha256(challengeToken),
        expiresAt: new Date(Date.now() + MFA_CHALLENGE_TTL_MS),
      });
      return reply.code(200).send({ ok: false, mfaRequired: true, challengeToken });
    }
    return issueSession(app, reply, user.id, cfg.sessionTtlHours);
  });

  app.post("/api/auth/mfa/verify", async (request, reply) => {
    const body = (request.body ?? {}) as { challengeToken?: string; code?: string };
    const challengeToken = typeof body.challengeToken === "string" ? body.challengeToken : "";
    const code = typeof body.code === "string" ? body.code : "";
    if (!challengeToken || !code) return reply.code(400).send({ error: "challengeToken and code are required" });
    const rows = await app.db
      .select()
      .from(schema.passwordResets)
      .where(and(eq(schema.passwordResets.tokenHash, sha256(challengeToken)), isNull(schema.passwordResets.usedAt), gt(schema.passwordResets.expiresAt, new Date())))
      .orderBy(desc(schema.passwordResets.createdAt))
      .limit(1);
    const challenge = rows[0];
    if (!challenge) return reply.code(401).send({ error: "Invalid or expired MFA challenge" });
    const userRows = await app.db.select().from(schema.users).where(eq(schema.users.id, challenge.userId)).limit(1);
    const user = userRows[0];
    if (!user || !user.mfaEnabled || !user.mfaSecret) return reply.code(401).send({ error: "MFA is not enabled for this account" });
    const isBackup = !/^\d{6}$/.test(code.replace(/\s/g, ""));
    let verified = false;
    if (!isBackup) {
      verified = verifyTotp(user.mfaSecret, code);
    } else {
      const hashes = user.mfaBackupCodeHashes ?? [];
      const idx = hashes.indexOf(backupCodeHash(code));
      if (idx >= 0) {
        const next = hashes.filter((_, i) => i !== idx);
        await app.db.update(schema.users).set({ mfaBackupCodeHashes: next }).where(eq(schema.users.id, user.id));
        verified = true;
      }
    }
    if (!verified) return reply.code(401).send({ error: "Invalid MFA code" });
    await app.db.update(schema.passwordResets).set({ usedAt: new Date() }).where(eq(schema.passwordResets.id, challenge.id));
    return issueSession(app, reply, user.id, cfg.sessionTtlHours);
  });

  app.post("/api/auth/mfa/setup", async (request, reply) => {
    const auth = requireAuth(request, reply);
    if (!auth) return;
    const secret = newTotpSecret();
    await app.db.update(schema.users).set({ mfaSecret: secret, mfaEnabled: false }).where(eq(schema.users.id, auth.user.id));
    return { secret, otpauthUri: totpUri("PATCHLINE", auth.user.email, secret) };
  });

  app.post("/api/auth/mfa/enable", async (request, reply) => {
    const auth = requireAuth(request, reply);
    if (!auth) return;
    const body = (request.body ?? {}) as { code?: string };
    const rows = await app.db.select().from(schema.users).where(eq(schema.users.id, auth.user.id)).limit(1);
    const user = rows[0];
    if (!user?.mfaSecret) return reply.code(400).send({ error: "Run MFA setup first" });
    if (!verifyTotp(user.mfaSecret, typeof body.code === "string" ? body.code : "")) {
      return reply.code(401).send({ error: "Invalid code" });
    }
    const codes = newBackupCodes(8);
    await app.db
      .update(schema.users)
      .set({ mfaEnabled: true, mfaBackupCodeHashes: codes.map(backupCodeHash) })
      .where(eq(schema.users.id, user.id));
    return { ok: true, backupCodes: codes };
  });

  app.post("/api/auth/mfa/disable", async (request, reply) => {
    const auth = requireAuth(request, reply);
    if (!auth) return;
    const body = (request.body ?? {}) as { code?: string };
    const rows = await app.db.select().from(schema.users).where(eq(schema.users.id, auth.user.id)).limit(1);
    const user = rows[0];
    if (!user?.mfaEnabled || !user.mfaSecret) return reply.code(400).send({ error: "MFA is not enabled" });
    if (!verifyTotp(user.mfaSecret, typeof body.code === "string" ? body.code : "")) {
      return reply.code(401).send({ error: "Invalid code" });
    }
    await app.db.update(schema.users).set({ mfaEnabled: false, mfaSecret: null, mfaBackupCodeHashes: [] }).where(eq(schema.users.id, user.id));
    return { ok: true };
  });

  app.post("/api/auth/password-reset/request", async (request, reply) => {
    const body = (request.body ?? {}) as { email?: string };
    const email = typeof body.email === "string" ? body.email.toLowerCase().trim() : "";
    if (!email) return reply.code(400).send({ error: "email is required" });
    const rows = await app.db.select().from(schema.users).where(eq(schema.users.email, email)).limit(1);
    const user = rows[0];
    // Always respond identically (no account enumeration). In production the
    // token is delivered out-of-band (email/SMS); it is returned here only
    // when demo mode is on so the flow can be exercised end-to-end locally.
    if (!user) return { ok: true };
    const token = newOpaqueToken("rst");
    await app.db.insert(schema.passwordResets).values({
      userId: user.id,
      tokenHash: sha256(token),
      expiresAt: new Date(Date.now() + RESET_TTL_MS),
    });
    return { ok: true, ...(cfg.demoMode ? { demoResetToken: token } : {}) };
  });

  app.post("/api/auth/password-reset/confirm", async (request, reply) => {
    const body = (request.body ?? {}) as { token?: string; newPassword?: string };
    const token = typeof body.token === "string" ? body.token : "";
    const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
    if (!token || newPassword.length < 8) {
      return reply.code(400).send({ error: "token and a newPassword of at least 8 characters are required" });
    }
    const rows = await app.db
      .select()
      .from(schema.passwordResets)
      .where(and(eq(schema.passwordResets.tokenHash, sha256(token)), isNull(schema.passwordResets.usedAt), gt(schema.passwordResets.expiresAt, new Date())))
      .orderBy(desc(schema.passwordResets.createdAt))
      .limit(1);
    const reset = rows[0];
    if (!reset) return reply.code(400).send({ error: "Invalid or expired reset token" });
    const passwordHash = await hashPassword(newPassword);
    await app.db
      .update(schema.users)
      .set({ passwordHash, failedLoginCount: 0, lockedUntil: null })
      .where(eq(schema.users.id, reset.userId));
    await app.db.update(schema.passwordResets).set({ usedAt: new Date() }).where(eq(schema.passwordResets.id, reset.id));
    await app.db.delete(schema.authSessions).where(eq(schema.authSessions.userId, reset.userId));
    return { ok: true };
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
