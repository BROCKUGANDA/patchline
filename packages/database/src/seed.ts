import { getDbHandle, migrate } from "@patchline/database";
import { buildServer } from "../../../apps/api/src/server.ts";
import { DEMO_PASSWORD, seedDemoOrganisation } from "../../../apps/api/src/seed-demo.ts";

/**
 * Seeds a demo organisation with logins for each role, the configured Twilio
 * reporting number and the demonstration world. Idempotent: rerunning does not
 * duplicate. The server runs the same helper on first boot when DEMO_MODE is on.
 */
async function main(): Promise<void> {
  await migrate();
  const server = await buildServer();
  await seedDemoOrganisation(server);
  await server.close();
  const handle = await getDbHandle();
  if (handle.mode === "pglite") await handle.close();
  console.log(
    `Seeded demo tenant. Logins: admin@patchline.demo / reviewer@patchline.demo / field@patchline.demo (password ${DEMO_PASSWORD})`,
  );
}

await main();
