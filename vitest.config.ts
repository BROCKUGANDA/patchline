import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@patchline/contracts": r("./packages/contracts/src/index.ts"),
      "@patchline/database": r("./packages/database/src/index.ts"),
      "@patchline/incident-engine": r("./packages/incident-engine/src/index.ts"),
      "@patchline/agent": r("./packages/agent/src/index.ts"),
      "@patchline/voice-engine": r("./packages/voice-engine/src/index.ts"),
      "@patchline/dispatch-engine": r("./packages/dispatch-engine/src/index.ts"),
      "@patchline/notifications": r("./packages/notifications/src/index.ts"),
      "@patchline/integrations": r("./packages/integrations/src/index.ts"),
      "@patchline/security": r("./packages/security/src/index.ts"),
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    testTimeout: 30000,
    hookTimeout: 60000,
  },
});
