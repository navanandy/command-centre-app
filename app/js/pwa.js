import { emit, state } from "./store.js";

export function startPwa() {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    state.installEvent = event;
    emit();
  });
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register("./sw.js").then((registration) => {
    state.swReg = registration;
    const ready = () => {
      if (registration.waiting && navigator.serviceWorker.controller) {
        state.updateReady = true;
        emit();
      }
    };
    registration.addEventListener("updatefound", () => {
      registration.installing?.addEventListener("statechange", () => {
        if (registration.installing?.state === "installed" || registration.waiting) ready();
      });
    });
    ready();
  }).catch(() => {});
  let refreshing = false;
  navigator.serviceWorker.addEventListener("controllerchange", () => {
    if (refreshing) return;
    refreshing = true;
    location.reload();
  });
}

export function applyUpdate() {
  state.swReg?.waiting?.postMessage({ type: "SKIP_WAITING" });
}
