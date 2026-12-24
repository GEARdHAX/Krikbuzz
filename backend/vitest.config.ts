import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      supertest: path.resolve(__dirname, "node_modules/supertest/index.js"),
      bcryptjs: path.resolve(__dirname, "node_modules/bcryptjs/index.js"),
    },
  },
  test: {
    include: ["../tests/**/*.test.ts"],
    environment: "node",
  },
});
