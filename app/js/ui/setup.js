import { PAYMENT_TERM_OPTIONS, TERMS_HINT, VAT_PRESETS } from "../defaults.js";
import { button, field, h } from "../dom.js";
import { APP_CONFIG } from "../../../config.js";
import { notify, resizeImageFile, state, enterDemo, finishSetup } from "../store.js";

export function renderSetup() {
  const draft = state.setupDraft || state.settings;
  const step = state.setupStep || 0;
  const steps = ["Welcome", "Business", "Logo", "VAT", "Terms", "Prices", "Backup"];
  const box = h("div", { class: "wizard", role: "dialog", "aria-modal": "true", "aria-labelledby": "setup-title" });
  box.append(h("p", { class: "eyebrow" }, `Step ${step + 1} of ${steps.length}`), h("h2", { id: "setup-title" }, steps[step]));
  if (step === 0) box.append(welcome());
  if (step === 1) box.append(business(draft));
  if (step === 2) box.append(logo(draft));
  if (step === 3) box.append(vat(draft));
  if (step === 4) box.append(terms(draft));
  if (step === 5) box.append(prices());
  if (step === 6) box.append(backup(draft));
  if (step > 0) {
    box.append(h("div", { class: "button-row" },
      button("Back", { onClick: () => { state.setupStep -= 1; refresh(); } }),
      step < 6 ? button("Skip", { onClick: () => advance(draft, true) }) : null,
      step < 6 ? button("Next", { class: "primary", onClick: () => advance(draft, false) }) : button("Finish", { class: "primary", onClick: () => done(draft) }),
    ));
  }
  return box;
}

function refresh() {
  window.dispatchEvent(new HashChangeEvent("hashchange"));
}

function advance(draft, skipping) {
  if ((state.setupStep === 1) && !String(draft.businessName || "").trim()) {
    notify("Enter a business name. The other steps can be skipped.");
    return;
  }
  state.setupStep += 1;
  refresh();
  void skipping;
}

function welcome() {
  return h("div", null,
    h("p", null, `${APP_CONFIG.productName} keeps your prices, customers and documents on this phone or laptop. It works with no signal.`),
    h("div", { class: "button-row" },
      button("Try the demo", { onClick: () => enterDemo() }),
      button("Set up my business", { class: "primary", onClick: () => { state.modal = { name: "unlock", error: "" }; refresh(); } }),
    ),
  );
}

function business(draft) {
  const row = (id, key, label, type = "text") => field(id, label, h(type === "area" ? "textarea" : "input", {
    id, type: type === "area" ? null : type, value: draft[key] || "",
    onInput: (event) => { draft[key] = event.target.value; },
  }));
  return h("div", null,
    row("wiz-name", "businessName", "Business name"),
    row("wiz-contact", "contactName", "Contact name"),
    row("wiz-phone", "phone", "Phone"),
    row("wiz-email", "email", "Email", "email"),
    row("wiz-address", "address", "Address", "area"),
    row("wiz-web", "website", "Website"),
    row("wiz-reg", "companyNumber", "Company or registration number"),
    row("wiz-iban", "iban", "IBAN"),
    row("wiz-bic", "bic", "BIC"),
    field("wiz-bank", "Show bank details on invoices", h("input", { id: "wiz-bank", type: "checkbox", checked: draft.bankOnInvoices, onChange: (event) => { draft.bankOnInvoices = event.target.checked; } })),
  );
}

function logo(draft) {
  return h("div", null,
    field("wiz-logo", "Logo, PNG or JPG, up to 2 MB", h("input", { id: "wiz-logo", type: "file", accept: "image/png,image/jpeg", onChange: (event) => resizeImageFile(event.target.files?.[0]).then((logo) => { state.setupLogo = logo; refresh(); }).catch((error) => notify(error.message)) })),
    state.setupLogo?.dataUrl ? h("img", { src: state.setupLogo.dataUrl, alt: "Logo preview", class: "logo-preview" }) : null,
    field("wiz-color", "Accent colour", h("input", { id: "wiz-color", type: "color", value: draft.accentColor || "#3d4c59", onInput: (event) => { draft.accentColor = event.target.value; } })),
    h("p", { class: "hint" }, "The colour is used on quotes and invoices."),
  );
}

function vat(draft) {
  return h("div", null,
    field("wiz-vat", "Are you VAT registered?", h("select", { id: "wiz-vat", onChange: (event) => { draft.vatRegistered = event.target.value === "yes"; refresh(); } },
      h("option", { value: "no", selected: !draft.vatRegistered }, "No"),
      h("option", { value: "yes", selected: draft.vatRegistered }, "Yes"))),
    draft.vatRegistered ? field("wiz-vatno", "VAT number", h("input", { id: "wiz-vatno", value: draft.vatNumber || "", onInput: (event) => { draft.vatNumber = event.target.value; } })) : null,
    draft.vatRegistered ? field("wiz-rate", "Default VAT rate", h("select", { id: "wiz-rate", onChange: (event) => { draft.defaultVatRate = Number(event.target.value); } },
      VAT_PRESETS.map((rate) => h("option", { value: String(rate), selected: Number(draft.defaultVatRate) === rate }, `${rate}%`)),
      h("option", { value: "custom" }, "Custom"))) : null,
    h("p", { class: "hint" }, "Check the right rate for your work with your accountant. This app does not give tax advice."),
  );
}

function terms(draft) {
  return h("div", null,
    field("wiz-days", "Quote valid for (days)", h("input", { id: "wiz-days", inputmode: "numeric", value: draft.quoteValidityDays, onInput: (event) => { draft.quoteValidityDays = Number(event.target.value) || 0; } })),
    field("wiz-pay", "Payment terms", h("select", { id: "wiz-pay", onChange: (event) => { draft.paymentTerms = event.target.value; } },
      PAYMENT_TERM_OPTIONS.map(([value, label]) => h("option", { value, selected: draft.paymentTerms === value }, label)))),
    field("wiz-dep", "Default deposit percent", h("input", { id: "wiz-dep", inputmode: "decimal", value: draft.defaultDepositPercent, onInput: (event) => { draft.defaultDepositPercent = Number(event.target.value) || 0; } })),
    field("wiz-q-foot", "Quote terms / footer", h("textarea", { id: "wiz-q-foot", placeholder: TERMS_HINT, value: draft.quoteFooter || "", onInput: (event) => { draft.quoteFooter = event.target.value; } })),
    field("wiz-i-foot", "Invoice terms / footer", h("textarea", { id: "wiz-i-foot", placeholder: TERMS_HINT, value: draft.invoiceFooter || "", onInput: (event) => { draft.invoiceFooter = event.target.value; } })),
    h("p", { class: "hint" }, "These start empty. You are responsible for the terms and claims on your own quotes and invoices."),
  );
}

function prices() {
  return h("div", null,
    h("p", null, "Start from the sample price book, then change the figures to your own. Sample prices stay marked until you edit them."),
    field("wiz-prices", "Price book", h("select", { id: "wiz-prices", onChange: (event) => { state.setupPriceChoice = event.target.value; } },
      h("option", { value: "sample", selected: state.setupPriceChoice !== "empty" && state.setupPriceChoice !== "keep" }, "Start from the sample price book"),
      h("option", { value: "empty", selected: state.setupPriceChoice === "empty" }, "Start empty"),
      state.pricebook?.jobs?.length ? h("option", { value: "keep", selected: state.setupPriceChoice === "keep" }, "Keep my current prices") : null,
    )),
  );
}

function backup() {
  return h("div", null,
    h("p", null, "Your quotes and customers are stored only on this device, so clearing the browser or losing the phone loses them unless you have exported a backup."),
    button("Finish", { class: "primary", onClick: () => done(state.setupDraft) }),
  );
}

function done(draft) {
  finishSetup(draft, state.setupLogo, state.setupPriceChoice || "sample").catch((error) => notify(error.message));
}
