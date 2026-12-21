import { APP_CONFIG } from "./config.js";

document.querySelectorAll("[data-config='product']").forEach((node) => {
  node.textContent = APP_CONFIG.productName;
});
document.querySelectorAll("[data-config='tagline']").forEach((node) => {
  node.textContent = APP_CONFIG.tagline;
});
document.querySelectorAll("[data-config='price']").forEach((node) => {
  node.textContent = APP_CONFIG.priceText;
});
document.querySelectorAll("[data-config='updates']").forEach((node) => {
  node.textContent = APP_CONFIG.updatesNote;
});
document.querySelectorAll("[data-config='buy']").forEach((node) => {
  node.href = APP_CONFIG.buyUrl;
});
document.querySelectorAll("[data-config='support']").forEach((node) => {
  node.href = `mailto:${APP_CONFIG.supportEmail}`;
  node.textContent = APP_CONFIG.supportEmail;
});
document.title = `${APP_CONFIG.productName} — quotes and invoices for trades`;

const button = document.querySelector("#menu-button");
const nav = document.querySelector("#site-nav");
button?.addEventListener("click", () => {
  const open = nav.classList.toggle("open");
  button.setAttribute("aria-expanded", open ? "true" : "false");
});
