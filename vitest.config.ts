import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@showme/shared": path.resolve(__dirname, "shared/src/index.ts"),
    },
  },
  test: {
    globals: true,
    include: [
      "shared/src/**/*.test.ts",
      "server/src/**/*.test.ts",
      "web/src/**/*.test.{ts,tsx}",
      "userscript/**/*.test.ts",
    ],
    environmentMatchGlobs: [
      ["web/src/**/*.test.{ts,tsx}", "jsdom"],
      ["userscript/**/*.test.ts", "jsdom"],
    ],
    setupFiles: ["web/src/test-setup.ts"],
  },
});
