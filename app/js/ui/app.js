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
const MOBILE_NAV = [
  ["dashboard", "Home"],
  ["leads", "Leads"],
  ["pricer", "Pricer"],
  ["documents", "Docs"],
];
const MORE_NAV = [
  ["pricebook", "Price book"],
  ["templates", "Templates"],
  ["settings", "Settings"],
];

function icon(name) {
  const paths = {
    dashboard: "M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-5v-6H10v6H5a1 1 0 0 1-1-1z",
    leads: "M16 11a4 4 0 1 0-8 0 4 4 0 0 0 8 0zM4 20a8 8 0 0 1 16 0",
    pricer: "M4 7h16M4 12h10M4 17h7M16 14l4 4-4 4",
    documents: "M7 3h7l5 5v13H7zM14 3v5h5",
    pricebook: "M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 0-3 3zM5 4v16",
    templates: "M5 5h14v4H5zM5 11h14v8H5z",
    settings: "M12 8.5A3.5 3.5 0 1 0 12 15.5 3.5 3.5 0 0 0 12 8.5zM4 12h2m12 0h2M12 4v2m0 12v2",
    more: "M6 12h.01M12 12h.01M18 12h.01",
  };
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("fill", "none");
  svg.setAttribute("stroke", "currentColor");
  svg.setAttribute("stroke-width", "1.8");
  svg.setAttribute("stroke-linecap", "round");
  svg.setAttribute("stroke-linejoin", "round");
  const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
  path.setAttribute("d", paths[name] || paths.more);
  svg.append(path);
  return svg;
}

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
  const accent = sanitizeColor(color || "#0f766e");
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
    ...NAV.map(([id, label]) => h("a", { href: `#/${id}`, class: route.name === id ? "is-on" : "", "aria-current": route.name === id ? "page" : null }, icon(id), label)),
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
  if (state.moreOpen) col.append(moreSheet(route));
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
  const moreOn = MORE_NAV.some(([id]) => id === route.name) || state.moreOpen;
  return h("nav", { class: "tabbar", "aria-label": "Main" },
    ...MOBILE_NAV.map(([id, label]) => h("a", {
      href: `#/${id}`,
      class: route.name === id ? "is-on" : "",
      "aria-current": route.name === id ? "page" : null,
      onClick: () => { state.moreOpen = false; },
    }, icon(id), h("span", null, label))),
    h("button", {
      type: "button",
      class: moreOn ? "more-btn is-on" : "more-btn",
      "aria-expanded": state.moreOpen ? "true" : "false",
      onClick: () => { state.moreOpen = !state.moreOpen; emit(); },
    }, icon("more"), h("span", null, "More")),
  );
}

function moreSheet(route) {
  return h("nav", { class: "more-sheet", "aria-label": "More" },
    ...MORE_NAV.map(([id, label]) => h("a", {
      href: `#/${id}`,
      class: route.name === id ? "is-on" : "",
      onClick: () => { state.moreOpen = false; },
    }, icon(id), label)),
  );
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
