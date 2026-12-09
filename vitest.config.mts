import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./", import.meta.url)),
      // `server-only` throws outside a React Server Components build; tests import server modules directly.
      "server-only": fileURLToPath(new URL("./node_modules/server-only/empty.js", import.meta.url)),
    },
  },
  test: {
    // Logic tests run in Node; component tests opt into a DOM with a `// @vitest-environment jsdom` line.
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      include: ["lib/**", "prompts/**", "app/**/*.{ts,tsx}", "components/**"],
      // The landing page is visual (WebGL, motion) and checked by tests/landing.test.ts, not line by line.
      exclude: ["components/site/**"],
      reporter: ["text-summary", "text"],
      // Set just below the measured numbers, so coverage can only go up.
      thresholds: { statements: 99, branches: 95, functions: 99, lines: 99 },
    },
  },
});
