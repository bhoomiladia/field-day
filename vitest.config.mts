import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./", import.meta.url)) } },
  test: {
    // Logic tests run in Node; component tests opt into a DOM with a `// @vitest-environment jsdom` line.
    environment: "node",
    include: ["tests/**/*.test.{ts,tsx}"],
    coverage: {
      provider: "v8",
      include: ["lib/**", "prompts/**", "app/api/**", "components/**"],
      // The landing page is visual (WebGL, motion) and checked by tests/landing.test.ts, not line by line.
      exclude: ["components/site/**"],
      reporter: ["text-summary", "text"],
    },
  },
});
