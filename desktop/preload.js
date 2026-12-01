// @ts-check
"use strict";
// Sandboxed preload: the only bridge between the page and the main process. It exposes `window.lighthouseDesktop`
// (typed in api.d.ts) made of ipcRenderer.invoke wrappers and event subscriptions, never ipcRenderer itself.
// A sandboxed preload can only require "electron", so nothing else is loaded here.
const { contextBridge, ipcRenderer } = require("electron");

/** @type {{ version?: string, driveEnabled?: boolean }} */
let info = {};
try {
  info = ipcRenderer.sendSync("lighthouse:sync-info") || {};
} catch {
  info = {};
}

/** @param {string} channel @param {...unknown} args */
const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

/**
 * @param {string} channel
 * @param {(payload: any) => void} callback
 * @returns {() => void} unsubscribe
 */
function subscribe(channel, callback) {
  if (typeof callback !== "function") return () => {};
  const listener = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

contextBridge.exposeInMainWorld("lighthouseDesktop", {
  version: String(info.version || ""),
  platform: process.platform,
  library: {
    info: () => invoke("library:info"),
    retry: () => invoke("library:retry"),
    list: () => invoke("library:list"),
    read: (file) => invoke("library:read", file),
    save: (input) => invoke("library:save", input),
    autosave: (input) => invoke("library:autosave", input),
    rename: (file, newName) => invoke("library:rename", file, newName),
    remove: (file, labels) => invoke("library:remove", file, labels),
    openFolder: () => invoke("library:open-folder"),
    migrate: (entries) => invoke("library:migrate", entries),
    onChanged: (callback) => subscribe("library:changed", callback),
    onAutosaved: (callback) => subscribe("library:autosaved", callback),
    onAutosaveError: (callback) => subscribe("library:autosave-error", callback),
  },
  files: {
    open: () => invoke("files:open"),
    saveAs: (text, suggestedName) => invoke("files:save-as", text, suggestedName),
  },
  presentation: {
    set: (presenting) => invoke("presentation:set", presenting),
    info: () => invoke("presentation:info"),
  },
  updates: {
    onNotice: (callback) => {
      const unsubscribe = subscribe("updates:notice", callback);
      // a banner that was already showing when the page was (re)loaded
      invoke("updates:current").then((notice) => {
        if (notice && typeof callback === "function") callback(notice);
      }, () => {});
      return unsubscribe;
    },
    download: () => invoke("updates:download"),
    install: () => invoke("updates:install"),
    openReleasePage: () => invoke("updates:open-release-page"),
  },
  prefs: {
    get: (key) => invoke("prefs:get", key),
    set: (key, value) => invoke("prefs:set", key, value),
  },
  drive: {
    enabled: Boolean(info.driveEnabled),
    signIn: () => invoke("drive:sign-in"),
  },
});
