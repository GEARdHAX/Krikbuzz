import path from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const frontendDir = path.dirname(fileURLToPath(import.meta.url));
const frontendModules = path.resolve(frontendDir, "node_modules");

// The M7 tests live in the repo-level tests/ folder, outside this app.
// Point their bare package imports at this app's node_modules so they resolve.
const sharedPackages = [
  "react",
  "react-dom",
  "@tanstack/react-query",
  "@testing-library/react",
  "@testing-library/dom",
];

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: [
      { find: "@", replacement: path.resolve(frontendDir, "src") },
      ...sharedPackages.map((name) => ({
        find: name,
        replacement: path.join(frontendModules, name),
      })),
    ],
  },
  // Let the dev server read the tests/ folder, which sits outside this app.
  server: {
    fs: { allow: [".."] },
  },
  test: {
    environment: "jsdom",
    globals: true,
    include: ["../tests/M7/**/*.test.{ts,tsx}"],
    setupFiles: ["../tests/M7/setup.ts"],
  },
});
