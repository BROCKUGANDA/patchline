import { eq } from "drizzle-orm";
import { getDbHandle, migrate, schema } from "@patchline/database";
import { hashPassword } from "@patchline/security";
import { buildServer } from "../../../apps/api/src/server.ts";
import { seedDemoTenant } from "../../../apps/api/src/seed-demo.ts";

/**
 * Seeds a demo organisation with logins for each role, a Twilio-style phone
 * number and the demonstration world. Idempotent: rerunning does not duplicate.
 */
const DEMO_PASSWORD = "patchline-demo";

async function main(): Promise<void> {
  await migrate();
  const server = await buildServer();
  const db = server.db;
  const existing = await db.select({ id: schema.tenants.id }).from(schema.tenants).where(eq(schema.tenants.slug, "northwind-demo")).limit(1);
  let tenantId = existing[0]?.id;
  if (!tenantId) {
    const rows = await db
      .insert(schema.tenants)
      .values({ slug: "northwind-demo", name: "Northwind Utilities (Demo)", settings: { demo: true } })
      .returning();
    tenantId = rows[0]!.id;
  }
  const users = [
    { email: "admin@patchline.demo", name: "Ada Operator", role: "ADMIN" },
    { email: "reviewer@patchline.demo", name: "Ravi Reviewer", role: "REVIEWER" },
    { email: "field@patchline.demo", name: "Femi Field", role: "FIELD" },
  ];
  const passwordHash = await hashPassword(DEMO_PASSWORD);
  for (const u of users) {
    const found = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, u.email)).limit(1);
    let userId = found[0]?.id;
    if (!userId) {
      const rows = await db.insert(schema.users).values({ email: u.email, name: u.name, passwordHash }).returning();
      userId = rows[0]!.id;
    }
    await db.insert(schema.tenantMemberships).values({ tenantId, userId, role: u.role }).onConflictDoNothing();
  }
  // Prefer the real Twilio line configured in .env so inbound calls and the
  // hosted callback trigger route to the demo tenant straight after seeding.
  const phone = process.env.DEMO_PHONE_NUMBER ?? process.env.TWILIO_PHONE_NUMBER ?? "+15550100000";
  await db.insert(schema.phoneNumbers).values({ tenantId, e164: phone, label: "Demo reporting line" }).onConflictDoNothing();
  await db.insert(schema.roles).values([
    { key: "ADMIN", label: "Administrator", permissions: ["*"] },
    { key: "REVIEWER", label: "Reviewer", permissions: ["incident:verify", "dispatch:approve", "incident:read"] },
    { key: "OPERATOR", label: "Operator", permissions: ["incident:read", "dispatch:propose", "asset:write"] },
    { key: "FIELD", label: "Field technician", permissions: ["incident:read", "evidence:write"] },
    { key: "VIEWER", label: "Viewer", permissions: ["incident:read"] },
  ]).onConflictDoNothing();
  await seedDemoTenant(server, tenantId, "Northwind Utilities (Demo)");
  await server.close();
  const handle = await getDbHandle();
  if (handle.mode === "pglite") await handle.close();
  console.log(`Seeded demo tenant. Logins: admin@patchline.demo / reviewer@patchline.demo / field@patchline.demo (password ${DEMO_PASSWORD})`);
}

await main();
