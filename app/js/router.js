// Lighthouse app UI: router.
import { t } from "./core/locale.js";
import { $, body } from "./dom.js";
import { callLazy, hooks, lazyFn } from "./lazy.js";
import { APP_TITLE } from "./messages.js";
import { render } from "./presenter/render.js";
import { LIBRARY_ROUTE, activate, freshExample } from "./state.js";

/* ---------- 15. Routes ---------- */

const ROUTES = {
  "#/prompt": { view: "prompt", title: t("nav.generateAi"), enter: lazyFn("prompt", "refreshPrompt") },
  "#/editar": { view: "editor", title: t("nav.editSermon"), enter: lazyFn("editor", "refreshEditor") },
  "#/novo": { view: "editor", title: t("nav.newSermon"), enter: lazyFn("newview", "startNewSermon") },
};
const PRESENTER_ROUTE = { view: "presenter", title: "", enter: render };
// A deep link (used by the landing page) that makes the example current, then shows the presentation.
const EXAMPLE_ROUTE = "#/exemplo";

let routeToken = 0;

export async function route() {
  if (location.hash === EXAMPLE_ROUTE) {
    window.history.replaceState(null, "", location.pathname + location.search + "#/");
    activate(await freshExample()); // asks first when there are unsaved changes; cancelling keeps the current sermon
  }
  // A deep link: the address becomes "#/" and the side panel opens over the presenter.
  const library = location.hash === LIBRARY_ROUTE;
  if (library) window.history.replaceState(null, "", location.pathname + location.search + "#/");
  const target = ROUTES[location.hash] || PRESENTER_ROUTE;
  body.dataset.view = target.view;
  document.title = target.title ? `${target.title} · ${APP_TITLE}` : APP_TITLE;
  hooks.hideToast?.();
  hooks.closeMenu?.();
  hooks.setDesign?.(false);
  hooks.setTimers?.(false);
  if (target.view !== "editor") hooks.clearEditor?.();
  document.querySelectorAll(".view").forEach((section) => (section.hidden = section.id !== `view-${target.view}`));
  const token = ++routeToken;
  const entered = target.enter();
  hooks.syncPresenting?.();
  if (!library) hooks.closeLibrary?.({ restoreFocus: false });
  if (target === PRESENTER_ROUTE) {
    if (library) callLazy("library", "openLibrary", { opener: $("btnLibrary") });
    return;
  }
  // A lazy view is built once its chunk is in; the focus waits for it (and is skipped if another route came first).
  Promise.resolve(entered).then(() => {
    if (token !== routeToken) return;
    const section = $(`view-${target.view}`);
    section.scrollTop = 0;
    section.querySelector("h1").focus({ preventScroll: true });
  });
}
