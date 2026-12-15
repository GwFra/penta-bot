import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    setupFiles: ["test/setup.ts"],
    // describe/it/expect/vi as globals, typed by "vitest/globals" in
    // tsconfig.json - test files don't need to import them.
    globals: true,
    clearMocks: true,
    restoreMocks: true,
    coverage: {
      provider: "v8",
      // Listing src/ also reports files no test imports (at 0%).
      include: ["src/**/*.ts"],
      reporter: ["text", "text-summary", "json-summary"],
    },
  },
});
