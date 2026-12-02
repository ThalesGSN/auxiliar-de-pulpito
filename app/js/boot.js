// Entry point (index.html loads only this): the stored look first, then the language file, then the app.
// The app's modules call t() while they load, so they are imported only after the language file is in.
// The page stays hidden (data-booting) until the app has rendered, so nothing flashes in the wrong theme or language.
import { applyStoredAppearance } from "./look.js";
import { loadI18n } from "./i18n.js";

try {
  applyStoredAppearance();
  await loadI18n();
  await import("./main.js");
} finally {
  document.documentElement.removeAttribute("data-booting");
}
