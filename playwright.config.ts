import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "./tests",
  timeout: 30_000,
  use: {
    baseURL: "http://127.0.0.1:3099",
    headless: true,
  },
  webServer: {
    command: "npm run start -- -H 127.0.0.1 -p 3099",
    url: "http://127.0.0.1:3099/api/health",
    reuseExistingServer: false,
    timeout: 60_000,
    env: {
      ADMIN_SECRET: "klyqo-dev-studio-key",
      ADMIN_PORTAL_SLUG: "klyqo-dev-portal",
      KLYQO_DATA_FILE: ".klyqo-test-data.json",
    },
  },
});
