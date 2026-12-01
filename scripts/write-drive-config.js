#!/usr/bin/env node
// Writes desktop/drive-client.json (git-ignored) from DRIVE_DESKTOP_CLIENT_ID and DRIVE_DESKTOP_CLIENT_SECRET, so the
// packaged desktop app can sign in to Google Drive. Used by .github/workflows/desktop-release.yml before electron-builder.
// Never prints the values. With the variables missing or invalid it writes nothing and Drive stays hidden in that build.
"use strict";
const fs = require("node:fs");
const { formatBuildConfig, BUILD_FILE } = require("../desktop/config");

const text = formatBuildConfig({
  clientId: process.env.DRIVE_DESKTOP_CLIENT_ID,
  clientSecret: process.env.DRIVE_DESKTOP_CLIENT_SECRET,
});

if (text === null) {
  fs.rmSync(BUILD_FILE, { force: true });
  console.warn("Drive desktop client not set (or invalid): Google Drive will be hidden in this build.");
} else {
  fs.writeFileSync(BUILD_FILE, text, { mode: 0o600 });
  console.log("Wrote the Drive desktop client to desktop/drive-client.json.");
}
