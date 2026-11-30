import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:3187";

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
    env: { NEXT_TELEMETRY_DISABLED: "1" },
  },
});
