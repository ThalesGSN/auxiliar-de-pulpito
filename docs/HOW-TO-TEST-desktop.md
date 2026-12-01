# How to test: desktop app (Electron)

Branch: `feature/electron-app`.

## Automated

```bash
npm install
npx playwright install chromium
npm run test:all
```

- `npm run test:unit` and `npm run test:e2e` run the web suite, unchanged. It includes:
  - `test/e2e/desktop-seam.spec.js`, which checks that the desktop-only elements stay hidden on the web, the storage warning is still shown and no extra request is made;
  - `test/e2e/landing-download.spec.js`, for the download buttons on the landing page.
- `npm run test:desktop:unit` runs node:test on `desktop/lib/*`, in temporary folders with Electron mocked out. It covers:
  - the storage layer, autosave and migration;
  - IPC path validation;
  - the update policy;
  - the presentation lifecycle and Do Not Disturb;
  - Drive OAuth and the CSP.
- `npm run test:desktop:e2e` runs Playwright's `_electron` against the real app.
  - It points the Documents and userData folders at temporary folders (`LIGHTHOUSE_DOCUMENTS_DIR`, `LIGHTHOUSE_USER_DATA`), with test hooks on (`LIGHTHOUSE_TEST=1`).
  - These overrides only work in an unpackaged run; a packaged build ignores them.
  - On Linux without a display, run it as `xvfb-run -a npm run test:desktop:e2e`.

The contract the tests rely on is in [`test/desktop/CONTRACT.md`](../test/desktop/CONTRACT.md).

## Run in development

```bash
npm run desktop:dev
```

1. The app opens on the cover. Check that `~/Documents/Lighthouse Sermons/` exists.
2. Open **☰**. The panel should show the folder path and **Abrir pasta**, and no localStorage warning. The version is at the bottom.
3. Click **Editar** and change a title. Within about 1 s a `<title>.srm` file appears in the folder.
4. Copy another `.srm` file into the folder with Finder or Explorer. It should appear in the panel without a reload.
5. Rename an entry and check the file name changes. Delete one and check it is in the Trash or Recycle Bin.
6. Start a presentation. On macOS, run `pmset -g assertions | grep -i lighthouse` (or look for an Electron `PreventUserIdleDisplaySleep` assertion): it should be listed. End the presentation, or quit with ⌘Q mid-presentation, and the assertion is gone.
7. On GNOME: `gsettings get org.gnome.desktop.notifications show-banners` reads `false` while presenting and `true` afterwards. Kill the app with `kill -9` mid-presentation and launch it again: the setting is restored.
8. Make the folder unwritable (`chmod a-w ~/Documents/"Lighthouse Sermons"`). The panel shows the error with **Tentar novamente**. Undo the change with `chmod u+w`.

## Build an installer locally

```bash
npm run desktop:dist                 # installers for the current OS, in dist/
npx electron-builder --mac dir       # quick unpacked .app, no dmg
npx electron-builder --win nsis      # Windows installer (from Windows, or macOS/Linux with Wine)
npx electron-builder --linux AppImage
```

To include Google Drive in a local build, write the client first. The file is git-ignored; delete it when you are done:

```bash
DRIVE_DESKTOP_CLIENT_ID=… DRIVE_DESKTOP_CLIENT_SECRET=… node scripts/write-drive-config.js
```

In `npm run desktop:dev`, set `LIGHTHOUSE_DRIVE_CLIENT_ID` and `LIGHTHOUSE_DRIVE_CLIENT_SECRET` instead. The release workflow reads the client from the repository secrets `DRIVE_DESKTOP_CLIENT_ID` and `DRIVE_DESKTOP_CLIENT_SECRET`.

The builds are unsigned (see the README for how to open them the first time). On macOS, `CSC_IDENTITY_AUTO_DISCOVERY=false npm run desktop:dist` stops electron-builder from picking up a signing identity from your keychain.

## Test an update with a pre-release

Updates come from GitHub Releases, through `.github/workflows/desktop-release.yml`, which runs on every `v*` tag. A tag containing `-` is published as a pre-release. Installed pre-release builds see newer pre-releases; normal builds ignore them.

1. Set `"version": "2.1.0-beta.1"` in `package.json`, commit, then run `git tag v2.1.0-beta.1 && git push origin v2.1.0-beta.1`.
2. Wait for the workflow to finish, then install `2.1.0-beta.1` from that pre-release on Windows or as a Linux AppImage. Those are the platforms that auto-install while unsigned.
3. Bump the version to `2.1.0-beta.2`, commit, tag `v2.1.0-beta.2` and push it.
4. Start the installed beta.1. About 10 s later, a banner offers version 2.1.0-beta.2. Click **Baixar**, then **Reiniciar para instalar**. The app restarts and shows 2.1.0-beta.2 at the bottom of the panel.
5. Start a presentation before step 4: the banner should only appear after the presentation ends.
6. Go offline: there should be no banner and no error.
7. On macOS (unsigned), the banner opens the Release page instead of downloading.

Delete the test pre-releases and tags afterwards. The workflow fails if the tag does not match the `package.json` version.
