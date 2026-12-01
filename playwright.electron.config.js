// @ts-check
// Playwright config for the Electron desktop app (test/desktop/e2e). No web server: each test
// launches Electron on the repo root (package.json "main": desktop/main.js) in test mode.
const { defineConfig } = require("@playwright/test");

module.exports = defineConfig({
  testDir: "test/desktop/e2e",
  timeout: 60000,
  expect: { timeout: 7000 },
  fullyParallel: false,
  workers: 1,
  reporter: "list",
  use: {
    trace: "retain-on-failure",
  },
});
