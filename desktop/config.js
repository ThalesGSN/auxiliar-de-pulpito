// @ts-check
"use strict";
// Desktop settings that are not secrets. Google's "Desktop app" OAuth client id and secret are public by design for installed
// apps (Google's documentation says the secret cannot be kept confidential). Leave both empty to hide Google Drive on desktop;
// set them here, or through the environment, after creating the client (see the README).
module.exports = {
  driveClientId: process.env.LIGHTHOUSE_DRIVE_CLIENT_ID || "",
  driveClientSecret: process.env.LIGHTHOUSE_DRIVE_CLIENT_SECRET || "",
};
