import { APP_CONFIG } from "../../../config.js";
import { button, field, h } from "../dom.js";
import { contrastInk, sanitizeColor } from "../money.js";
import { applyUpdate } from "../pwa.js";
import { emit, enterDemo, guardWrite, navigate, notify, state, unlockWithKey } from "../store.js";
import { renderSetup } from "./setup.js";

const viewCache = {};
const viewLoaders = {
  dashboard: () => import("./dashboard.js").then((mod) => mod.renderDashboard),
  leads: () => import("./leads.js").then((mod) => mod.renderLeads),
  pricer: () => import("./pricer.js").then((mod) => mod.renderPricer),
  documents: () => import("./documents.js").then((mod) => mod.renderDocuments),
  pricebook: () => import("./pricebook.js").then((mod) => mod.renderPricebook),
  templates: () => import("./templates.js").then((mod) => mod.renderTemplates),
  settings: () => import("./settings.js").then((mod) => mod.renderSettings),
};

const NAV = [
  ["dashboard", "Dashboard"],
  ["leads", "Leads"],
  ["pricer", "Pricer"],
  ["documents", "Documents"],
  ["pricebook", "Price book"],
  ["templates", "Templates"],
  ["settings", "Settings"],
];

let accentSheet;
let lastHash = "";
let pendingFocus = null;

export function currentRoute() {
  const raw = (location.hash || "#/dashboard").replace(/^#\/?/, "");
  const [path, query] = raw.split("?");
  const parts = path.split("/").filter(Boolean);
  return { name: parts[0] || "dashboard", id: parts[1] || "", params: Object.fromEntries(new URLSearchParams(query || "")) };
}

export function render() {
  const root = document.getElementById("app");
  if (!root) return;
  applyAccent(state.settings?.accentColor);
  const hash = location.hash || "#/dashboard";
  const preserve = hash === lastHash;
  const active = document.activeElement;
  const focusId = preserve ? active?.id || "" : "";
  const start = preserve ? active?.selectionStart : null;
  const end = preserve ? active?.selectionEnd : null;
  const scroll = preserve ? document.querySelector(".main")?.scrollTop || 0 : 0;
  lastHash = hash;
  pendingFocus = preserve ? { focusId, start, end, scroll } : null;
  if (!state.booted) {
    root.replaceChildren(h("p", { class: "banner" }, "Opening…"));
    return;
  }
  if (state.bootError) {
    root.replaceChildren(h("p", { class: "error", role: "alert" }, state.bootError));
    return;
  }
  root.replaceChildren(shell(currentRoute()));
  restoreFocus(preserve, focusId, start, end, scroll);
}

function restoreFocus(preserve, focusId, start, end, scroll) {
  if (!preserve) return;
  const scroller = document.querySelector(".main");
  if (scroller) scroller.scrollTop = scroll;
  if (!focusId) return;
  const next = document.getElementById(focusId);
  if (!next) return;
  next.focus();
  if (typeof start === "number" && next.setSelectionRange) {
    try { next.setSelectionRange(start, end); } catch { /* number inputs */ }
  }
}

function applyAccent(color) {
  const accent = sanitizeColor(color || "#3d4c59");
  const ink = contrastInk(accent);
  const css = `:root{--accent:${accent};--on-accent:${ink}}`;
  if (!accentSheet) {
    accentSheet = new CSSStyleSheet();
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, accentSheet];
  }
  accentSheet.replaceSync(css);
}

function shell(route) {
  const layout = h("div", { class: "shell" });
  layout.append(rail(route), column(route));
  if (state.showSetup) layout.append(renderSetup());
  if (state.modal?.name === "unlock") layout.append(unlockDialog());
  if (state.toast) layout.append(h("p", { class: "toast", role: "status" }, state.toast));
  return layout;
}

function rail(route) {
  return h("nav", { class: "rail", "aria-label": "Main" },
    h("p", { class: "brand" }, APP_CONFIG.productName),
    ...NAV.map(([id, label]) => h("a", { href: `#/${id}`, class: route.name === id ? "is-on" : "", "aria-current": route.name === id ? "page" : null }, label)),
  );
}

function column(route) {
  const col = h("div", { class: "column" });
  const bar = h("header", { class: "topbar" },
    state.logo?.dataUrl ? h("img", { src: state.logo.dataUrl, alt: "", class: "top-logo" }) : null,
    h("p", { class: "top-name" }, state.settings?.businessName || APP_CONFIG.productName),
  );
  col.append(bar);
  if (state.updateReady) {
    col.append(h("div", { class: "banner" }, "Update available. Reload ", button("Reload", { onClick: () => applyUpdate() })));
  }
  if (state.demo) {
    col.append(h("div", { class: "banner", role: "status" },
      "Demo mode (read only). Enter your licence key to unlock. ",
      button("Enter key", { onClick: () => { state.modal = { name: "unlock", error: "" }; emit(); } }),
      h("a", { class: "text-link", href: APP_CONFIG.buyUrl }, "Buy"),
    ));
  }
  if (state.backupBanner) {
    col.append(h("div", { class: "banner" }, "Your quotes and customers are stored only on this device. The last backup is over 14 days old and the data has changed. Export a backup so a lost phone does not lose the records. ",
      button("Export", { onClick: () => navigate("settings") })));
  }
  const main = h("main", { class: "main", id: "main" });
  draw(main, route);
  col.append(main, tabbar(route));
  return col;
}

let viewToken = 0;

function draw(main, route) {
  if (route.name === "install") {
    renderInstall(main);
    return;
  }
  if (state.showSetup && state.setupStep === 0) return;
  const name = viewLoaders[route.name] ? route.name : "dashboard";
  const paint = (renderView) => {
    main.replaceChildren();
    renderView(main, route);
    if (pendingFocus) restoreFocus(true, pendingFocus.focusId, pendingFocus.start, pendingFocus.end, pendingFocus.scroll);
  };
  if (viewCache[name]) {
    paint(viewCache[name]);
    return;
  }
  const token = ++viewToken;
  viewLoaders[name]().then((renderView) => {
    viewCache[name] = renderView;
    if (token !== viewToken) return;
    paint(renderView);
  }).catch((error) => {
    main.append(h("p", { class: "error", role: "alert" }, error?.message || "This screen did not open."));
  });
}

function tabbar(route) {
  return h("nav", { class: "tabbar", "aria-label": "Main" }, NAV.map(([id, label]) => h("a", {
    href: `#/${id}`,
    class: route.name === id ? "is-on" : "",
    "aria-current": route.name === id ? "page" : null,
  }, h("span", null, label))));
}

function unlockDialog() {
  let value = "";
  return h("div", { class: "wizard", role: "dialog", "aria-modal": "true", "aria-labelledby": "unlock-title" },
    h("h2", { id: "unlock-title" }, "Enter your licence key"),
    h("p", null, "Paste the whole key. It is checked on this device, with no network call."),
    field("licence-key", "Licence key", h("textarea", { id: "licence-key", onInput: (event) => { value = event.target.value; } })),
    state.modal.error ? h("p", { class: "error", role: "alert" }, state.modal.error) : null,
    h("div", { class: "button-row" },
      button("Unlock", { class: "primary", onClick: () => submitKey(value) }),
      button("Cancel", { onClick: () => { state.modal = null; emit(); } }),
      h("a", { class: "text-link", href: APP_CONFIG.buyUrl }, "Buy"),
    ),
  );
}

async function submitKey(value) {
  if (state.demo && !confirm("Unlocking clears the sample data on this device and starts setup. The licence is saved on this device.")) return;
  const result = await unlockWithKey(value);
  if (!result.ok) {
    state.modal = { name: "unlock", error: result.error };
    emit();
    return;
  }
  notify("Unlocked.");
}

function renderInstall(main) {
  main.append(
    h("h1", { id: "page-title", tabindex: "-1" }, "Install on your phone"),
    h("section", { class: "card" }, h("h2", null, "iPhone"), h("ol", null,
      h("li", null, "Open this app in Safari."),
      h("li", null, "Tap Share."),
      h("li", null, "Tap Add to Home Screen."),
      h("li", null, "Open it from the icon. It runs full screen and keeps working with no signal."),
    )),
    h("section", { class: "card" }, h("h2", null, "Android"), h("ol", null,
      h("li", null, "Open this app in Chrome."),
      h("li", null, "Tap Install app, or the menu and then Install app."),
      h("li", null, "Open it from the icon."),
    )),
    state.installEvent ? button("Install app", { class: "primary", onClick: async () => { state.installEvent.prompt(); await state.installEvent.userChoice; state.installEvent = null; emit(); } }) : h("p", { class: "hint" }, "If you do not see an install button, use the browser menu. That is normal on iPhone."),
    button("Back", { onClick: () => navigate("settings") }),
  );
  void guardWrite;
  void enterDemo;
}
