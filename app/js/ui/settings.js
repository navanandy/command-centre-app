import { backupSummary, documentsToCsv, leadsToCsv, parseBackup, paymentsToCsv } from "../backup.js";
import { PAYMENT_TERM_OPTIONS, TERMS_HINT, VAT_PRESETS } from "../defaults.js";
import { button, downloadText, field, h, readFile } from "../dom.js";
import { APP_CONFIG } from "../../../config.js";
import { formatDate, todayISO } from "../money.js";
import { commitBackup, commitV1, downloadBackup, guardWrite, navigate, notify, openSetup, resizeImageFile, saveCounters, saveLogo, saveSettings, state, updateNextNumber } from "../store.js";
import { buildBackup } from "../backup.js";

export function renderSettings(main) {
  const settings = state.settings;
  main.append(h("h1", { id: "page-title", tabindex: "-1" }, "Settings"));
  if (state.demo) main.append(h("p", { class: "banner" }, "Demo mode is read only. Enter a licence key to save settings."));
  main.append(businessForm(settings));
  main.append(vatForm(settings));
  main.append(termsForm(settings));
  main.append(numberForm());
  main.append(sourceForm(settings));
  main.append(licenceCard());
  main.append(backupCard());
  main.append(h("div", { class: "button-row" },
    button("Run setup again", { onClick: () => openSetup() }),
    button("Install on your phone", { onClick: () => navigate("install") }),
  ));
}

function businessForm(settings) {
  const draft = { ...settings };
  const bind = (id, key, type = "text") => field(id, labelFor(key), h("input", {
    id, type, value: draft[key] || "", disabled: state.demo,
    onInput: (event) => { draft[key] = event.target.value; },
  }));
  return h("form", { class: "card", onSubmit: (event) => { event.preventDefault(); saveSettings({ ...settings, ...draft }).then(() => notify("Saved.")).catch((error) => notify(error.message)); } },
    h("h2", null, "Business"),
    bind("set-name", "businessName"),
    bind("set-contact", "contactName"),
    bind("set-phone", "phone"),
    bind("set-email", "email", "email"),
    field("set-address", "Address", h("textarea", { id: "set-address", disabled: state.demo, value: draft.address || "", onInput: (event) => { draft.address = event.target.value; } })),
    bind("set-web", "website"),
    bind("set-reg", "companyNumber"),
    bind("set-iban", "iban"),
    bind("set-bic", "bic"),
    field("set-bank-toggle", "Show bank details on invoices", h("input", { id: "set-bank-toggle", type: "checkbox", disabled: state.demo, checked: draft.bankOnInvoices, onChange: (event) => { draft.bankOnInvoices = event.target.checked; } })),
    field("set-symbol", "Currency symbol", h("input", { id: "set-symbol", value: draft.currencySymbol || "€", disabled: state.demo, onInput: (event) => { draft.currencySymbol = event.target.value; } })),
    field("set-color", "Accent colour", h("input", { id: "set-color", type: "color", value: draft.accentColor || "#3d4c59", disabled: state.demo, onInput: (event) => { draft.accentColor = event.target.value; } })),
    field("set-logo", "Logo PNG or JPG, up to 2 MB", h("input", { id: "set-logo", type: "file", accept: "image/png,image/jpeg", disabled: state.demo, onChange: (event) => resizeImageFile(event.target.files?.[0]).then((logo) => saveLogo(logo)).catch((error) => notify(error.message)) })),
    state.logo?.dataUrl ? h("img", { src: state.logo.dataUrl, alt: "Current logo", class: "logo-preview" }) : null,
    h("button", { type: "submit", class: "primary", disabled: state.demo }, "Save business details"),
  );
}

function labelFor(key) {
  return { businessName: "Business name", contactName: "Contact name", phone: "Phone", email: "Email", website: "Website", companyNumber: "Company number", iban: "IBAN", bic: "BIC" }[key] || key;
}

function vatForm(settings) {
  const draft = { ...settings };
  return h("form", { class: "card", onSubmit: (event) => { event.preventDefault(); saveSettings({ ...settings, ...draft }); notify("Saved."); } },
    h("h2", null, "VAT"),
    field("set-vat-reg", "VAT registered", h("input", { id: "set-vat-reg", type: "checkbox", checked: draft.vatRegistered, disabled: state.demo, onChange: (event) => { draft.vatRegistered = event.target.checked; } })),
    field("set-vat-no", "VAT number", h("input", { id: "set-vat-no", value: draft.vatNumber || "", disabled: state.demo, onInput: (event) => { draft.vatNumber = event.target.value; } })),
    field("set-vat-rate", "Default VAT rate", h("select", { id: "set-vat-rate", disabled: state.demo, onChange: (event) => { draft.defaultVatRate = Number(event.target.value); } },
      VAT_PRESETS.map((rate) => h("option", { value: String(rate), selected: Number(draft.defaultVatRate) === rate }, `${rate}%`)))),
    h("p", { class: "hint" }, "Check the right rate for your work with your accountant. This app does not give tax advice."),
    h("button", { type: "submit", class: "primary", disabled: state.demo }, "Save VAT"),
  );
}

function termsForm(settings) {
  const draft = { ...settings };
  return h("form", { class: "card", onSubmit: (event) => { event.preventDefault(); saveSettings({ ...settings, ...draft }); notify("Saved."); } },
    h("h2", null, "Terms and defaults"),
    field("set-validity", "Quote validity (days)", h("input", { id: "set-validity", inputmode: "numeric", value: draft.quoteValidityDays, disabled: state.demo, onInput: (event) => { draft.quoteValidityDays = Number(event.target.value) || 0; } })),
    field("set-terms", "Payment terms", h("select", { id: "set-terms", disabled: state.demo, onChange: (event) => { draft.paymentTerms = event.target.value; } },
      PAYMENT_TERM_OPTIONS.map(([value, label]) => h("option", { value, selected: draft.paymentTerms === value }, label)))),
    field("set-deposit", "Default deposit percent", h("input", { id: "set-deposit", inputmode: "decimal", value: draft.defaultDepositPercent, disabled: state.demo, onInput: (event) => { draft.defaultDepositPercent = Number(event.target.value) || 0; } })),
    field("set-quote-footer", "Quote terms / footer", h("textarea", { id: "set-quote-footer", placeholder: TERMS_HINT, value: draft.quoteFooter || "", disabled: state.demo, onInput: (event) => { draft.quoteFooter = event.target.value; } }), "Leave this empty if you do not want terms printed. Anything you write is your own wording."),
    field("set-invoice-footer", "Invoice terms / footer", h("textarea", { id: "set-invoice-footer", placeholder: TERMS_HINT, value: draft.invoiceFooter || "", disabled: state.demo, onInput: (event) => { draft.invoiceFooter = event.target.value; } })),
    h("button", { type: "submit", class: "primary", disabled: state.demo }, "Save terms"),
  );
}

function numberForm() {
  const quote = state.settings.quoteNumber;
  const invoice = state.settings.invoiceNumber;
  const draft = { quote: { ...quote }, invoice: { ...invoice }, quoteNext: state.counters?.quote?.seq || 1, invoiceNext: state.counters?.invoice?.seq || 1 };
  return h("form", { class: "card", onSubmit: (event) => {
    event.preventDefault();
    if (!guardWrite()) return;
    try {
      const counters = updateNextNumber("quote", Number(draft.quoteNext));
      const both = updateNextNumber.call ? null : null;
      let next = updateNextNumber("quote", Number(draft.quoteNext));
      state.counters = next;
      next = updateNextNumber("invoice", Number(draft.invoiceNext));
      state.settings.quoteNumber = draft.quote;
      state.settings.invoiceNumber = draft.invoice;
      saveSettings(state.settings).then(() => saveCounters(next)).then(() => notify("Numbering saved."));
    } catch (error) {
      notify(error.message);
    }
  } },
    h("h2", null, "Numbering"),
    h("p", { class: "hint" }, "Numbers are assigned when a quote is sent or an invoice is issued. Drafts do not use a number. The sequence does not skip or reuse a number on its own."),
    prefixFields("quote", draft),
    field("next-quote", "Next quote number", h("input", { id: "next-quote", inputmode: "numeric", value: draft.quoteNext, disabled: state.demo, onInput: (event) => { draft.quoteNext = event.target.value; } })),
    prefixFields("invoice", draft),
    field("next-invoice", "Next invoice number", h("input", { id: "next-invoice", inputmode: "numeric", value: draft.invoiceNext, disabled: state.demo, onInput: (event) => { draft.invoiceNext = event.target.value; } })),
    h("button", { type: "submit", class: "primary", disabled: state.demo }, "Save numbering"),
  );
}

function prefixFields(kind, draft) {
  const format = draft[kind];
  return h("fieldset", null,
    h("legend", null, kind === "quote" ? "Quotes" : "Invoices"),
    field(`${kind}-prefix`, "Prefix", h("input", { id: `${kind}-prefix`, value: format.prefix, disabled: state.demo, onInput: (event) => { format.prefix = event.target.value; } })),
    field(`${kind}-pad`, "Digits", h("input", { id: `${kind}-pad`, inputmode: "numeric", value: format.padding, disabled: state.demo, onInput: (event) => { format.padding = Number(event.target.value) || 4; } })),
    field(`${kind}-year`, "Include the year", h("input", { id: `${kind}-year`, type: "checkbox", checked: format.includeYear !== false, disabled: state.demo, onChange: (event) => { format.includeYear = event.target.checked; } })),
    field(`${kind}-reset`, "Start again at 0001 each January", h("input", { id: `${kind}-reset`, type: "checkbox", checked: Boolean(format.resetYearly), disabled: state.demo, onChange: (event) => { format.resetYearly = event.target.checked; } })),
  );
}

function sourceForm(settings) {
  const sources = settings.leadSources.map((source) => ({ ...source }));
  return h("form", { class: "card", onSubmit: (event) => { event.preventDefault(); saveSettings({ ...settings, leadSources: sources.filter((source) => source.label.trim()) }); notify("Sources saved."); } },
    h("h2", null, "Lead sources"),
    ...sources.map((source, index) => h("div", { class: "job-row" },
      h("input", { "aria-label": "Source name", value: source.label, disabled: state.demo, onInput: (event) => { source.label = event.target.value; } }),
      button("Remove", { type: "button", disabled: state.demo, onClick: () => { sources.splice(index, 1); saveSettings({ ...settings, leadSources: sources }); } }),
    )),
    button("Add source", { type: "button", disabled: state.demo, onClick: () => { sources.push({ id: `source-${Date.now()}`, label: "New source" }); saveSettings({ ...settings, leadSources: sources }); } }),
    h("button", { type: "submit", class: "primary", disabled: state.demo }, "Save sources"),
  );
}

function licenceCard() {
  if (state.demo || !state.licence) {
    return h("section", { class: "card" }, h("h2", null, "Licence"), h("p", null, "No licence saved on this device."), button("Enter key", { class: "primary", onClick: () => { state.modal = { name: "unlock", error: "" }; navigate("settings"); } }));
  }
  return h("section", { class: "card" },
    h("h2", null, "Licence"),
    h("p", null, `Licensed to ${state.licence.licensee}.`),
    h("p", null, `Updates until ${formatDate(state.licence.updatesUntil)}.`),
    h("p", { class: "hint" }, "A valid key unlocks this copy for good. The updates date is the included period of updates and support. It is not a cutoff, and the app does not phone home to check it. The same key can be used on up to 3 devices by honour."),
  );
}

function backupCard() {
  return h("section", { class: "card" },
    h("h2", null, "Backup"),
    h("p", null, "Your customers, prices and documents stay on this device. Export a file if you might change phones or clear the browser."),
    h("div", { class: "button-row" },
      button("Download backup", { class: "primary", onClick: async () => {
        const backup = await downloadBackup();
        if (!backup) return;
        downloadText(`command-centre-backup-${todayISO()}.json`, JSON.stringify(backup, null, 2));
      } }),
      button("Leads CSV", { onClick: () => { if (!guardWrite()) return; downloadText(`leads-${todayISO()}.csv`, leadsToCsv(state.leads), "text/csv"); } }),
      button("Documents CSV", { onClick: () => { if (!guardWrite()) return; downloadText(`documents-${todayISO()}.csv`, documentsToCsv(state.documents), "text/csv"); } }),
      button("Payments CSV", { onClick: () => { if (!guardWrite()) return; downloadText(`payments-${todayISO()}.csv`, paymentsToCsv(state.documents), "text/csv"); } }),
    ),
    field("import-backup", "Import a backup", h("input", { id: "import-backup", type: "file", accept: "application/json,.json", disabled: state.demo, onChange: (event) => stageImport(event.target.files?.[0], "backup") })),
    field("import-v1", "Import from v1", h("input", { id: "import-v1", type: "file", accept: "application/json,.json", disabled: state.demo, onChange: (event) => stageImport(event.target.files?.[0], "v1") })),
    h("p", { class: "hint" }, "On the old one-page app, the browser console can build the v1 file. The steps are in the README. A bad file is rejected and your current data is left as it is."),
    state.modal?.name === "import" ? importPanel() : null,
    h("p", { class: "muted" }, `${APP_CONFIG.productName} ${APP_CONFIG.version}`),
  );
}

async function stageImport(file, kind) {
  if (!file || !guardWrite()) return;
  try {
    const text = await readFile(file);
    if (kind === "backup") {
      const data = parseBackup(text);
      state.modal = { name: "import", kind, text, summary: backupSummary(data) };
    } else {
      const raw = JSON.parse(text);
      state.modal = { name: "import", kind, text, raw, summary: { leads: (raw.ecc_leads || []).length, documents: (raw.ecc_docs || []).length, business: raw.ecc_company?.name || "v1 file" } };
    }
    navigate("settings");
  } catch (error) {
    notify(error.message || "That file could not be read. Nothing was changed.");
  }
}

function importPanel() {
  const summary = state.modal.summary;
  return h("div", { class: "subcard" },
    h("h3", null, "Check this file before it replaces anything"),
    h("p", null, `${summary.business || ""} · ${summary.leads || 0} leads · ${summary.documents || 0} documents${summary.jobs != null ? ` · ${summary.jobs} prices` : ""}`),
    h("div", { class: "button-row" },
      button("Download a backup of what is here now", { onClick: async () => {
        if (!guardWrite()) return;
        const current = buildBackup(state, APP_CONFIG.version);
        downloadText(`command-centre-backup-${todayISO()}.json`, JSON.stringify(current, null, 2));
      } }),
      button("Replace everything", { class: "danger", onClick: () => runImport("replace") }),
      button("Merge, newest wins", { onClick: () => runImport("merge") }),
      button("Cancel", { onClick: () => { state.modal = null; navigate("settings"); } }),
    ),
  );
}

function runImport(mode) {
  const job = state.modal.kind === "v1" ? commitV1(state.modal.raw, mode) : commitBackup(state.modal.text, mode);
  job.catch((error) => notify(error.message));
}
