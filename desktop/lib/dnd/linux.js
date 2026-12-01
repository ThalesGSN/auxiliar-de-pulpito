// @ts-check
"use strict";
// GNOME only: turns notification banners off through gsettings while presenting, and back on afterwards.
// The marker is written before the change, so a crash can be undone at the next start; the setting is restored only when
// it is still the one this app set.

const SCHEMA = "org.gnome.desktop.notifications";
const KEY = "show-banners";

/**
 * @param {{ env: Record<string, string | undefined>, exec: (file: string, args: string[]) => Promise<{ stdout: string }>,
 *   marker: { read(): Promise<any>, write(data: object): Promise<void>, clear(): Promise<void> }, log?: (...args: unknown[]) => void }} options
 */
function createLinuxDnd({ env, exec, marker, log = () => {} }) {
  const isGnome = () => /gnome/i.test(String((env && env.XDG_CURRENT_DESKTOP) || ""));
  const readBanners = async () => (await exec("gsettings", ["get", SCHEMA, KEY])).stdout.trim() === "true";
  /** @param {boolean} value */
  const writeBanners = (value) => exec("gsettings", ["set", SCHEMA, KEY, String(value)]);

  async function supported() {
    if (!isGnome()) return false;
    try {
      await readBanners();
      return true;
    } catch {
      return false;
    }
  }

  async function enable() {
    if (!(await supported())) return { ok: false, supported: false };
    try {
      if (!(await readBanners())) return { ok: true, changed: false };
      await marker.write({ showBanners: true });
      await writeBanners(false);
      return { ok: true, changed: true };
    } catch (error) {
      log("gsettings: could not turn banners off", error);
      await marker.clear().catch(() => {});
      return { ok: false, supported: true };
    }
  }

  async function restore() {
    try {
      const saved = await marker.read();
      if (!saved) return;
      try {
        if (!(await readBanners())) await writeBanners(true);
      } catch (error) {
        log("gsettings: could not turn banners back on", error);
      }
      await marker.clear();
    } catch (error) {
      log("do not disturb: restore failed", error);
    }
  }

  return { supported, enable, restore, recover: restore };
}

module.exports = { createLinuxDnd, SCHEMA, KEY };
