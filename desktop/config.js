// @ts-check
"use strict";
// Desktop settings that are not secrets. Google's "Desktop app" OAuth client id and secret are public by design for installed
// apps (Google's documentation says the secret cannot be kept confidential). Leave both empty to hide Google Drive on desktop;
// set them here after creating the client (see the README). LIGHTHOUSE_DRIVE_CLIENT_ID / LIGHTHOUSE_DRIVE_CLIENT_SECRET
// override them in an unpackaged run only.
const BUILT_IN = { driveClientId: "", driveClientSecret: "" };

/**
 * @param {{ env: Record<string, string | undefined>, isPackaged: boolean }} options
 * @returns {{ driveClientId: string, driveClientSecret: string }}
 */
function getConfig({ env, isPackaged }) {
  const config = { ...BUILT_IN };
  if (!isPackaged && env) {
    if (env.LIGHTHOUSE_DRIVE_CLIENT_ID) config.driveClientId = env.LIGHTHOUSE_DRIVE_CLIENT_ID;
    if (env.LIGHTHOUSE_DRIVE_CLIENT_SECRET) config.driveClientSecret = env.LIGHTHOUSE_DRIVE_CLIENT_SECRET;
  }
  return config;
}

module.exports = { getConfig };
