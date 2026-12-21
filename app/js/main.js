import { APP_CONFIG } from "../../config.js";
import { startPwa } from "./pwa.js";
import { boot, subscribe } from "./store.js";
import { render } from "./ui/app.js";

document.title = APP_CONFIG.productName;
const apple = document.querySelector('meta[name="apple-mobile-web-app-title"]');
if (apple) apple.setAttribute("content", APP_CONFIG.productName);

subscribe(() => render());
window.addEventListener("hashchange", () => render());
boot();
window.addEventListener("load", () => {
  const start = () => startPwa();
  if ("requestIdleCallback" in window) requestIdleCallback(start, { timeout: 2000 });
  else setTimeout(start, 1200);
});
