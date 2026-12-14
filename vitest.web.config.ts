import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@patchline/contracts": r("./packages/contracts/src/index.ts"),
    },
  },
  test: {
    include: ["apps/web/**/*.test.{ts,tsx}"],
    environment: "jsdom",
    setupFiles: ["./tests/web/setup.ts"],
    testTimeout: 30000,
  },
});
