import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig } from "@playwright/test";

const publicVisit = process.env.LAPLACE_TEST_PUBLIC_VISIT === "1";
const port = publicVisit ? 3188 : 3187;
const baseURL = "http://127.0.0.1:" + port;
const sqliteDir = mkdtempSync(join(tmpdir(), "lapllace-playwright-"));
process.once("exit", () => rmSync(sqliteDir, { recursive: true, force: true }));

export default defineConfig({
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  use: { baseURL },
  projects: publicVisit ? [{ name: "public", testDir: "./tests/public" }] : [
    { name: "api", testDir: "./tests/api" },
    { name: "e2e", testDir: "./tests/e2e" },
    { name: "a11y", testDir: "./tests/a11y" },
  ],
  webServer: {
    command: "npm run start --workspace @lapllace/web -- --hostname 127.0.0.1 --port " + port,
    url: baseURL + "/api/health",
    env: {
      NEXT_TELEMETRY_DISABLED: "1",
      LAPLACE_TEST_FIXTURES: publicVisit ? "0" : "1",
      LAPLACE_G1_MODE: publicVisit ? "real" : "offline",
      LAPLACE_G1_CONFIG_PATH: "",
      LAPLACE_G1_SIGNERS_PATH: "",
      LAPLACE_G1_RPC_URL: "",
      LAPLACE_G1_PUBLIC_REFERENCE: "",
      LAPLACE_SQLITE_PATH: join(sqliteDir, "leases.sqlite"),
    },
  },
});
