import type { FastifyInstance } from "fastify";
import { and, eq } from "drizzle-orm";
import { schema } from "@patchline/database";
import { hashPassword } from "@patchline/security";
import { createReport } from "./services/incidents.ts";
import { createProposal } from "./services/dispatch.ts";

export const DEMO_TENANT_SLUG = "northwind-demo";
export const DEMO_PASSWORD = "patchline-demo";

/**
 * Idempotently seeds the demo organisation (tenant, role users, roles and the
 * configured Twilio reporting line) plus the demonstration incident world.
 * Shared by the `db:seed` script and the server's first boot on a fresh disk.
 */
export async function seedDemoOrganisation(
  app: FastifyInstance,
  opts: { phone?: string } = {},
): Promise<{ tenantId: string; created: boolean }> {
  const db = app.db;
  const existing = await db
    .select({ id: schema.tenants.id })
    .from(schema.tenants)
    .where(eq(schema.tenants.slug, DEMO_TENANT_SLUG))
    .limit(1);
  let tenantId = existing[0]?.id;
  const created = !tenantId;
  if (!tenantId) {
    const rows = await db
      .insert(schema.tenants)
      .values({ slug: DEMO_TENANT_SLUG, name: "Northwind Utilities (Demo)", settings: { demo: true } })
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
  // Prefer the real Twilio line so inbound calls and the hosted callback
  // trigger route to the demo tenant straight after seeding.
  const phone = opts.phone ?? process.env.DEMO_PHONE_NUMBER ?? process.env.TWILIO_PHONE_NUMBER ?? "+15550100000";
  await db.insert(schema.phoneNumbers).values({ tenantId, e164: phone, label: "Demo reporting line" }).onConflictDoNothing();
  await db
    .insert(schema.roles)
    .values([
      { key: "ADMIN", label: "Administrator", permissions: ["*"] },
      { key: "REVIEWER", label: "Reviewer", permissions: ["incident:verify", "dispatch:approve", "incident:read"] },
      { key: "OPERATOR", label: "Operator", permissions: ["incident:read", "dispatch:propose", "asset:write"] },
      { key: "FIELD", label: "Field technician", permissions: ["incident:read", "evidence:write"] },
      { key: "VIEWER", label: "Viewer", permissions: ["incident:read"] },
    ])
    .onConflictDoNothing();
  await seedDemoTenant(app, tenantId, "Northwind Utilities (Demo)");
  return { tenantId, created };
}

/**
 * Seeds a fully-labelled demonstration world for one tenant: fictional assets,
 * a water-point incident with two supporting community reports, a resolved
 * incident, teams and a pending dispatch proposal. Everything runs through the
 * production services; records are flagged isDemo and never masquerade as real
 * installations.
 */
export async function seedDemoTenant(app: FastifyInstance, tenantId: string, tenantName: string): Promise<void> {
  void tenantName;
  const existing = await app.db
    .select({ id: schema.infrastructureAssets.id })
    .from(schema.infrastructureAssets)
    .where(and(eq(schema.infrastructureAssets.tenantId, tenantId), eq(schema.infrastructureAssets.isDemo, true)))
    .limit(1);
  if (existing.length) return;

  const assets = await app.db
    .insert(schema.infrastructureAssets)
    .values([
      {
        tenantId, code: "DEMO-WP-001", name: "North Gate Community Hall Water Point", category: "WATER",
        description: "Hand pump serving the community hall and surrounding households. Demonstration asset.",
        locationName: "North Gate, beside the community hall", landmark: "Community hall main gate",
        lat: -1.2864, lng: 36.8172, condition: "DEGRADED", isDemo: true,
      },
      {
        tenantId, code: "DEMO-SL-014", name: "Market Road Streetlight Post 14", category: "STREETLIGHTING",
        description: "Public lighting mast on the market road. Demonstration asset.",
        locationName: "Market Road, east side", landmark: "Opposite the produce stalls",
        lat: -1.2871, lng: 36.8189, condition: "OPERATIONAL", isDemo: true,
      },
      {
        tenantId, code: "DEMO-DR-003", name: "Riverside Drainage Culvert 3", category: "ROADS_DRAINAGE",
        description: "Storm drainage culvert near the river crossing. Demonstration asset.",
        locationName: "Riverside Road", landmark: "Just before the footbridge",
        lat: -1.2851, lng: 36.8161, condition: "OUT_OF_SERVICE", isDemo: true,
      },
      {
        tenantId, code: "DEMO-EL-021", name: "West Ward Transformer Station", category: "ELECTRICAL",
        description: "Neighbourhood transformer serving West Ward. Demonstration asset.",
        locationName: "West Ward", landmark: "Corner of 4th Avenue",
        lat: -1.2890, lng: 36.8150, condition: "OPERATIONAL", isDemo: true,
      },
    ])
    .returning();

  const teams = await app.db
    .insert(schema.teams)
    .values([
      { tenantId, name: "Demo Water Response Unit", specialisations: ["WATER"], coverageArea: "North Gate", status: "AVAILABLE" },
      { tenantId, name: "Demo Electrical Crew", specialisations: ["ELECTRICAL", "STREETLIGHTING"], coverageArea: "West Ward / Market Road", status: "AVAILABLE" },
      { tenantId, name: "Demo Roads & Drainage Crew", specialisations: ["ROADS_DRAINAGE"], coverageArea: "Riverside", status: "BUSY" },
    ])
    .returning();

  const waterAsset = assets[0]!;
  const first = await createReport(app.db, {
    tenantId,
    tenantCode: "DEMO",
    actorType: "SYSTEM",
    actorName: "Demo seeder",
    isDemo: true,
    input: {
      description: "Water is no longer flowing from the community pump. People are walking to the next village for water since yesterday morning.",
      category: "WATER",
      assetId: waterAsset.id,
      locationText: "North Gate Community Hall water point",
      severity: "HIGH",
      source: "SEED",
      callerPhone: "+15550100001",
      callerName: "Demo caller A",
      smsConsent: true,
    },
  });

  // Second independent report on the same asset → correlation links it.
  const second = await createReport(app.db, {
    tenantId,
    tenantCode: "DEMO",
    actorType: "SYSTEM",
    actorName: "Demo seeder",
    isDemo: true,
    input: {
      description: "The pump at the hall isn't giving any water. Handle moves but nothing comes out.",
      category: "WATER",
      assetId: waterAsset.id,
      locationText: "North Gate community hall water pump",
      severity: "HIGH",
      source: "SEED",
      callerPhone: "+15550100002",
      callerName: "Demo caller B",
      smsConsent: true,
    },
  });

  // A resolved streetlight incident for history/analytics.
  const lightIncident = await createReport(app.db, {
    tenantId,
    tenantCode: "DEMO",
    actorType: "SYSTEM",
    actorName: "Demo seeder",
    isDemo: true,
    input: {
      description: "Streetlight on Market Road flickers and goes out completely at night.",
      category: "STREETLIGHTING",
      assetId: assets[1]!.id,
      locationText: "Market Road, east side",
      severity: "MEDIUM",
      source: "SEED",
      callerPhone: "+15550100003",
      smsConsent: false,
    },
  });
  await app.db.update(schema.incidents).set({ status: "VERIFIED_RESOLVED", resolvedAt: new Date(), updatedAt: new Date() }).where(eq(schema.incidents.id, lightIncident.incidentId));
  await app.db.insert(schema.incidentEvidence).values({
    tenantId, incidentId: lightIncident.incidentId, kind: "FIELD_REPORT",
    content: "Lamp head replaced and tested at dusk; light confirmed working.", submittedBy: "Demo field technician",
  });
  await app.db.insert(schema.verificationRecords).values({
    tenantId, incidentId: lightIncident.incidentId, outcome: "PASS",
    evidenceNotes: "Reviewed field photo and night test log.", verifiedBy: "Demo reviewer",
  });
  await app.db.insert(schema.auditEvents).values([
    { tenantId, incidentId: lightIncident.incidentId, actorType: "FIELD", actorName: "Demo field technician", action: "STATUS_CHANGED", fromStatus: "IN_PROGRESS", toStatus: "AWAITING_VERIFICATION", detail: "Field work complete" },
    { tenantId, incidentId: lightIncident.incidentId, actorType: "OPERATOR", actorName: "Demo reviewer", action: "STATUS_CHANGED", fromStatus: "AWAITING_VERIFICATION", toStatus: "VERIFIED_RESOLVED", detail: "Evidence reviewed" },
  ]);

  // Pending proposal on the water incident for the review workflow.
  await createProposal(
    { db: app.db, bus: app.eventBus, adapter: app.workOrderAdapter, tenantId },
    { incidentId: first.incidentId, teamId: teams[0]!.id, proposedBy: "PATCHLINE voice agent", notes: "No water at community hall; hand pump suspected." },
  );
  // `second` is intentionally unused: its only purpose is to produce a linked report.
  void second;

  await app.db.insert(schema.demoScenarios).values({
    tenantId,
    key: "water-point-primary",
    label: "Community water point failure",
    description: "Two independent callers report the North Gate water point. Reports are linked by the incident engine, a dispatch proposal awaits operator approval.",
    state: { incidentId: first.incidentId, reference: first.reference, reports: 2 },
  });
  await app.db.insert(schema.demoScenarios).values({
    tenantId,
    key: "streetlight-resolved",
    label: "Streetlight repaired and verified",
    description: "A completed incident showing evidence, verification and resolution.",
    state: { incidentId: lightIncident.incidentId, reference: lightIncident.reference },
  });

  app.eventBus.publish(tenantId, "demo.seeded", { at: new Date().toISOString() });
}
