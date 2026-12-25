import { defineConfig } from "@playwright/test";

// Browser checks for M7 (responsive layout and accessibility).
// Uses the Chrome already installed on this machine, so no browser download is needed.
export default defineConfig({
  testDir: "../tests/M7",
  testMatch: "**/*.spec.ts",
  timeout: 60_000,
  use: {
    baseURL: "http://localhost:4173",
    channel: "chrome",
  },
  webServer: {
    command: "npm run build && npx vite preview --port 4173 --strictPort",
    url: "http://localhost:4173",
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
