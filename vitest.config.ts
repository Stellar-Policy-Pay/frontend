import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/*.test.ts"],
    coverage: {
      include: ["src/lib/*.ts", "src/app/api/**/route.ts"],
      thresholds: { lines: 80 },
    },
  },
});
