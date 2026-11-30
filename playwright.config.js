// @ts-check
const { defineConfig, devices } = require("@playwright/test");

const projects = [
  {
    name: "desktop",
    use: { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 900 } },
    grepInvert: /@mobile-only/,
  },
  {
    name: "mobile",
    use: { ...devices["Pixel 5"] },
    grep: /@mobile/,
  },
];

// Optional: WebKit browsers may not be installed everywhere.
if (process.env.PW_WEBKIT === "1") {
  projects.push({
    name: "webkit",
    use: { ...devices["iPad (gen 7)"] },
    grep: /@smoke/,
  });
}

module.exports = defineConfig({
  testDir: "test/e2e",
  timeout: 30000,
  expect: { timeout: 5000 },
  fullyParallel: true,
  reporter: "list",
  use: {
    baseURL: "http://127.0.0.1:4173",
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
    trace: "retain-on-failure",
    // The service worker would hide requests from page.route; pwa.spec.js turns it back on.
    serviceWorkers: "block",
  },
  webServer: {
    command: "node scripts/serve.mjs",
    url: "http://127.0.0.1:4173/app/index.html",
    reuseExistingServer: !process.env.CI,
    env: { PORT: "4173" },
  },
  projects,
});
