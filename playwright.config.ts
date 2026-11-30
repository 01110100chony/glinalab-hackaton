import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3187";
const sqliteDir = mkdtempSync(join(tmpdir(), "lapllace-playwright-"));
process.once("exit", () => rmSync(sqliteDir, { recursive: true, force: true }));

export default defineConfig({
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL },
  projects: [
    { name: "api", testDir: "./tests/api" },
    { name: "e2e", testDir: "./tests/e2e" },
    { name: "a11y", testDir: "./tests/a11y" },
  ],
  webServer: {
    command: "npm run start --workspace @lapllace/web -- --hostname 127.0.0.1 --port 3187",
    url: baseURL + "/api/health",
    env: {
      NEXT_TELEMETRY_DISABLED: "1",
      LAPLACE_TEST_FIXTURES: "1",
      LAPLACE_SQLITE_PATH: join(sqliteDir, "leases.sqlite"),
    },
  },
});
