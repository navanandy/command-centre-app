import { documentsToCsv, paymentsToCsv } from "../backup.js";
import { PAYMENT_METHODS, balanceCents, effectiveStatus, fillTemplate, priceDocument, revenueSummary } from "../docs.js";
import { button, downloadText, field, h } from "../dom.js";
import { TERMS_HINT, PAYMENT_TERM_OPTIONS, VAT_PRESETS } from "../defaults.js";
import { centsToInput, eurosToCents, formatDate, formatMoney, todayISO, uid } from "../money.js";
import { beginDocument, convertQuote, deleteDocument, guardWrite, navigate, newDocument, notify, recordPayment, saveDocument, state, voidInvoice } from "../store.js";
import { renderPreview } from "./preview.js";

const DOC_FILTERS = [["all", "All"], ["quote", "Quotes"], ["invoice", "Invoices"], ["draft", "Drafts"], ["outstanding", "Outstanding"], ["overdue", "Overdue"], ["paid", "Paid"]];

export function renderDocuments(main, route) {
  if (route.params.docs) state.filters.docs = route.params.docs;
  if (route.id) {
    renderEditor(main, route);
    return;
  }
  const today = todayISO();
  const moneyOpts = { symbol: state.settings?.currencySymbol, currency: state.settings?.currency };
  main.append(h("div", { class: "page-head" },
    h("h1", { id: "page-title", tabindex: "-1" }, "Documents"),
    button("New quote", { class: "primary", onClick: () => navigate(`documents/new?fresh=${uid()}&type=quote`) }),
    button("New invoice", { onClick: () => navigate(`documents/new?fresh=${uid()}&type=invoice`) }),
  ));
  const periods = [["month", "This month"], ["year", "This year"], ["all", "All time"]];
  main.append(h("div", { class: "filters" }, periods.map(([id, label]) => button(label, {
    class: state.filters.revenue === id ? "chip is-on" : "chip",
    ariaPressed: state.filters.revenue === id ? "true" : "false",
    onClick: () => { state.filters.revenue = id; navigate("documents"); },
  }))));
  const summary = revenueSummary(state.documents, today, state.filters.revenue);
  main.append(h("div", { class: "tiles" },
    stat("Quoted", summary.quotedCents),
    stat("Invoiced", summary.invoicedCents),
    stat("Paid", summary.paidCents),
    stat("Outstanding", summary.outstandingCents),
  ));
  main.append(h("div", { class: "filters", role: "toolbar", "aria-label": "Document filter" }, DOC_FILTERS.map(([id, label]) => button(label, {
    class: state.filters.docs === id ? "chip is-on" : "chip",
    ariaPressed: state.filters.docs === id ? "true" : "false",
    onClick: () => { state.filters.docs = id; navigate(`documents?docs=${id}`); },
  }))));
  main.append(field("doc-search", "Search documents", h("input", {
    id: "doc-search", type: "search", value: state.filters.docQuery,
    onInput: (event) => { state.filters.docQuery = event.target.value; navigate(`documents?docs=${state.filters.docs}`); },
  })));
  const query = state.filters.docQuery.trim().toLowerCase();
  const rows = state.documents.filter((doc) => {
    const status = effectiveStatus(doc, today);
    if (state.filters.docs === "quote" && doc.type !== "quote") return false;
    if (state.filters.docs === "invoice" && doc.type !== "invoice") return false;
    if (state.filters.docs === "draft" && status !== "draft") return false;
    if (state.filters.docs === "paid" && status !== "paid") return false;
    if (state.filters.docs === "overdue" && status !== "overdue") return false;
    if (state.filters.docs === "outstanding" && !(doc.type === "invoice" && !["draft", "void", "paid"].includes(status) && balanceCents(doc) > 0)) return false;
    if (!query) return true;
    return [doc.number, doc.customer?.name, doc.jobDescription].join(" ").toLowerCase().includes(query);
  });
  if (!rows.length) main.append(h("p", { class: "muted" }, "No documents in this view."));
  main.append(h("div", { class: "stack" }, rows.map((doc) => docCard(doc, today, moneyOpts))));
  main.append(h("div", { class: "button-row" },
    button("Export documents CSV", { onClick: () => guardedDownload(`documents-${today}.csv`, documentsToCsv(state.documents)) }),
    button("Export payments CSV", { onClick: () => guardedDownload(`payments-${today}.csv`, paymentsToCsv(state.documents)) }),
  ));
}

function stat(label, cents) {
  return h("div", { class: "tile tile-static" }, h("span", { class: "tile-label" }, label), h("strong", { class: "tile-value" }, formatMoney(cents, { symbol: state.settings?.currencySymbol })));
}

function docCard(doc, today, moneyOpts) {
  const status = effectiveStatus(doc, today);
  const totals = priceDocument(doc);
  return h("article", { class: "card" },
    h("div", { class: "split" },
      h("h2", null, `${doc.type === "invoice" ? "Invoice" : "Quote"} ${doc.number || "(draft)"}`),
      h("span", { class: `status status-${status}` }, status),
    ),
    h("p", null, `${doc.customer?.name || "No customer"} · ${formatMoney(totals.totalCents, moneyOpts)}`),
    doc.type === "invoice" ? h("p", null, `Balance ${formatMoney(balanceCents(doc), moneyOpts)}`) : null,
    h("div", { class: "button-row" },
      button("Open", { class: "primary", onClick: () => navigate(`documents/${doc.id}`) }),
      doc.type === "invoice" && !["draft", "void", "paid"].includes(status) ? button("Mark paid", { onClick: () => markPaid(doc) }) : null,
    ),
  );
}

function markPaid(doc) {
  const balance = balanceCents(doc);
  recordPayment(doc.id, { amountCents: balance, date: todayISO(), method: "other" }).then(() => notify("Marked paid.")).catch((error) => notify(error.message));
}

function guardedDownload(name, text) {
  if (!guardWrite()) return;
  downloadText(name, text, "text/csv");
}

function ensureEditor(route) {
  if (route.params.token && state.editor && state.editorToken === route.params.token) return;
  if (route.params.fresh && state.editorToken !== route.params.fresh) {
    const lead = state.leads.find((item) => item.id === route.params.lead);
    state.editor = newDocument(route.params.type === "invoice" ? "invoice" : "quote", lead);
    state.editorToken = route.params.fresh;
    return;
  }
  if (route.id === "new") {
    if (!state.editor || state.editorToken !== "blank-new") {
      state.editor = newDocument(route.params.type === "invoice" ? "invoice" : "quote");
      state.editorToken = "blank-new";
    }
    return;
  }
  if (state.editor?.id !== route.id) {
    const doc = state.documents.find((item) => item.id === route.id);
    if (doc) {
      state.editor = structuredClone(doc);
      state.editorToken = doc.id;
    }
  }
}

function renderEditor(main, route) {
  ensureEditor(route);
  const doc = state.editor;
  if (!doc) {
    main.append(h("p", null, "That document is not on this device."));
    return;
  }
  const locked = Boolean(doc.locked && doc.type === "invoice");
  const disabled = state.demo || locked;
  const today = todayISO();
  const status = doc.number ? effectiveStatus(doc, today) : (doc.status || "draft");
  const patch = () => { state.editor = doc; };
  main.append(h("div", { class: "page-head" },
    h("h1", { id: "page-title", tabindex: "-1" }, doc.type === "invoice" ? "Invoice" : "Quote"),
    button("All documents", { onClick: () => navigate("documents") }),
  ));
  main.append(h("p", null, h("span", { class: `status status-${status}` }, status), doc.number ? ` ${doc.number}` : " Drafts do not use a number."));
  if (doc.quoteId) {
    const quote = state.documents.find((item) => item.id === doc.quoteId);
    main.append(h("p", null, `Linked quote ${quote?.number || ""}`));
  }
  const linked = state.documents.filter((item) => item.quoteId === doc.id);
  if (linked.length) main.append(h("p", null, `Linked invoices: ${linked.map((item) => item.number || "draft").join(", ")}`));
  if (state.demo) main.append(h("p", { class: "banner" }, "Demo mode. You can preview this document. Saving, backup and PDF download unlock with a licence key."));

  const form = h("div", { class: "doc-form" });
  form.append(field("cust-name", "Customer name", input("cust-name", doc.customer.name, (value) => { doc.customer.name = value; }, disabled)));
  form.append(field("cust-address", "Address", area("cust-address", doc.customer.address, (value) => { doc.customer.address = value; }, disabled)));
  form.append(field("cust-eircode", "Eircode", input("cust-eircode", doc.customer.eircode, (value) => { doc.customer.eircode = value; }, disabled)));
  form.append(field("cust-phone", "Phone", input("cust-phone", doc.customer.phone, (value) => { doc.customer.phone = value; }, disabled)));
  form.append(field("cust-email", "Email", input("cust-email", doc.customer.email, (value) => { doc.customer.email = value; }, disabled, "email")));
  form.append(field("cust-site", "Site address, if different", area("cust-site", doc.customer.siteAddress, (value) => { doc.customer.siteAddress = value; }, disabled)));
  form.append(field("job-desc", "Job description", area("job-desc", doc.jobDescription, (value) => { doc.jobDescription = value; }, disabled)));
  form.append(h("h2", null, "Lines"));
  doc.lines.forEach((line, index) => form.append(lineEditor(doc, line, index, disabled)));
  form.append(button("Add line", { disabled, onClick: () => { doc.lines.push({ id: uid(), description: "", quantity: 1, unit: "", unitPriceCents: 0, vatRate: state.settings?.vatRegistered ? Number(state.settings.defaultVatRate) : 0, discountType: "none", discountValue: 0 }); patch(); full(); } }));
  form.append(discountEditor(doc, disabled));
  form.append(field("vat-reverse", "VAT reverse charge applies", h("input", { id: "vat-reverse", type: "checkbox", checked: doc.vatReverseCharge, disabled, onChange: (event) => { doc.vatReverseCharge = event.target.checked; paint(); } })));
  form.append(field("issue-date", "Date", h("input", { id: "issue-date", type: "date", value: doc.issueDate || "", disabled, onInput: (event) => { doc.issueDate = event.target.value; paint(); } })));
  if (doc.type === "quote") form.append(field("valid-until", "Valid until", h("input", { id: "valid-until", type: "date", value: doc.validUntil || "", disabled, onInput: (event) => { doc.validUntil = event.target.value; paint(); } })));
  if (doc.type === "invoice") form.append(field("due-date", "Due date", h("input", { id: "due-date", type: "date", value: doc.dueDate || "", disabled, onInput: (event) => { doc.dueDate = event.target.value; paint(); } })));
  form.append(field("pay-terms", "Payment terms", h("select", { id: "pay-terms", disabled, value: doc.paymentTerms, onChange: (event) => { doc.paymentTerms = event.target.value; full(); } },
    PAYMENT_TERM_OPTIONS.map(([value, label]) => h("option", { value, selected: doc.paymentTerms === value }, label)))));
  if (doc.paymentTerms === "custom" || doc.paymentTerms === "stage") {
    form.append(field("pay-custom", "Custom terms", area("pay-custom", doc.paymentTermsCustom, (value) => { doc.paymentTermsCustom = value; }, disabled)));
  }
  if (doc.type === "quote") form.append(field("deposit", "Deposit percent", h("input", { id: "deposit", inputmode: "decimal", value: doc.depositPercent, disabled, onInput: (event) => { doc.depositPercent = Number(event.target.value) || 0; paint(); } })));
  form.append(field("doc-footer", "Terms and footer", area("doc-footer", doc.footer, (value) => { doc.footer = value; }, disabled, TERMS_HINT)));
  form.append(field("doc-notes", "Notes", area("doc-notes", doc.notes, (value) => { doc.notes = value; }, disabled)));

  const actions = h("div", { class: "button-row" });
  if (!locked) {
    actions.append(button("Save draft", { disabled: state.demo, onClick: () => saveDocument(doc, "draft").then(() => notify("Draft saved.")).catch((error) => notify(error.message)) }));
    actions.append(button(doc.type === "invoice" ? "Issue invoice" : "Mark sent", { class: "primary", disabled: state.demo, onClick: () => saveDocument(doc, doc.type === "invoice" ? "issued" : "sent").then((saved) => { if (saved) { notify(`${saved.number} saved.`); navigate(`documents/${saved.id}`); } }).catch((error) => notify(error.message)) }));
  }
  if (doc.type === "quote" && ["sent", "accepted", "converted"].includes(status)) {
    actions.append(button("Accept", { disabled: state.demo || status === "converted", onClick: () => saveDocument({ ...doc, status: "accepted" }, "accepted").catch((error) => notify(error.message)) }));
    actions.append(button("Convert to invoice", { class: "primary", disabled: state.demo, onClick: () => convertQuote(doc.id, { kind: "full" }).then((invoice) => invoice && navigate(`documents/${invoice.id}`)).catch((error) => notify(error.message)) }));
    actions.append(button("Deposit invoice", { disabled: state.demo, onClick: () => convertQuote(doc.id, { kind: "deposit", depositPercent: doc.depositPercent || state.settings.defaultDepositPercent }).then((invoice) => invoice && navigate(`documents/${invoice.id}`)).catch((error) => notify(error.message)) }));
    actions.append(button("Balance invoice", { disabled: state.demo, onClick: () => convertQuote(doc.id, { kind: "balance" }).then((invoice) => invoice && navigate(`documents/${invoice.id}`)).catch((error) => notify(error.message)) }));
  }
  actions.append(button("Preview PDF", { onClick: () => previewPdf(doc) }));
  actions.append(button("Download PDF", { disabled: state.demo, onClick: () => downloadPdf(doc) }));
  actions.append(button("Share", { disabled: state.demo, onClick: () => sharePdf(doc) }));
  actions.append(button("Print", { onClick: () => window.print() }));
  if (!doc.number) actions.append(button("Delete draft", { class: "danger", disabled: state.demo, onClick: () => deleteDocument(doc.id).then(() => navigate("documents")).catch((error) => notify(error.message)) }));
  if (doc.number && doc.type === "invoice" && doc.status !== "void") actions.append(button("Void", { class: "danger", disabled: state.demo, onClick: () => { state.modal = { name: "void", id: doc.id }; full(); } }));
  form.append(actions);
  if (doc.type === "invoice" && doc.number && doc.status !== "void") form.append(paymentForm(doc));
  if (status === "overdue") form.append(button("Copy payment reminder", { onClick: () => copyReminder(doc) }));
  if (state.modal?.name === "void" && state.modal.id === doc.id) form.append(voidForm(doc));

  const preview = h("div", { class: "preview-column" }, renderPreview(doc, state.settings, { demo: state.demo, logo: state.logo }));
  if (state.previewUrl) preview.append(h("iframe", { id: "pdf-frame", title: "PDF preview", src: state.previewUrl, class: "pdf-frame" }));
  main.append(h("div", { class: "doc-layout" }, form, preview));
}

function paint() {
  const preview = document.querySelector(".preview-column");
  if (!preview || !state.editor) return;
  const next = renderPreview(state.editor, state.settings, { demo: state.demo, logo: state.logo });
  const sheet = preview.querySelector(".sheet");
  if (sheet) sheet.replaceWith(next);
  else preview.prepend(next);
}

function full() {
  navigate(location.hash.replace(/^#\/?/, ""));
}

function input(id, value, set, disabled, type = "text") {
  return h("input", { id, type, value: value || "", disabled, onInput: (event) => { set(event.target.value); paint(); } });
}
function area(id, value, set, disabled, placeholder) {
  return h("textarea", { id, value: value || "", disabled, placeholder: placeholder || "", onInput: (event) => { set(event.target.value); paint(); } });
}

function lineEditor(doc, line, index, disabled) {
  return h("div", { class: "line-edit" },
    h("input", { "aria-label": "Line description", placeholder: "Description", value: line.description, disabled, onInput: (event) => { line.description = event.target.value; paint(); } }),
    h("input", { "aria-label": "Quantity", placeholder: "Qty", inputmode: "decimal", value: line.quantity, disabled, onInput: (event) => { const parsed = eurosToCents(event.target.value); line.quantity = parsed.ok ? parsed.value : 0; paint(); } }),
    h("input", { "aria-label": "Unit", placeholder: "Unit", value: line.unit, disabled, onInput: (event) => { line.unit = event.target.value; paint(); } }),
    h("input", { "aria-label": "Unit price in euro", placeholder: "Price €", inputmode: "decimal", value: centsToInput(line.unitPriceCents), disabled, onInput: (event) => { const parsed = eurosToCents(event.target.value); line.unitPriceCents = parsed.cents; paint(); } }),
    h("select", { "aria-label": "VAT rate", disabled, value: String(line.vatRate), onChange: (event) => { line.vatRate = Number(event.target.value); paint(); } },
      [...VAT_PRESETS, line.vatRate].filter((rate, index, list) => list.indexOf(Number(rate)) === index).map((rate) => h("option", { value: String(rate), selected: Number(rate) === Number(line.vatRate) }, `${rate}%`))),
    h("select", { "aria-label": "Line discount", disabled, value: line.discountType, onChange: (event) => { line.discountType = event.target.value; full(); } },
      [["none", "No discount"], ["percent", "Percent off"], ["amount", "Euro off"]].map(([value, label]) => h("option", { value, selected: line.discountType === value }, label))),
    line.discountType !== "none" ? h("input", { "aria-label": "Discount value", inputmode: "decimal", value: line.discountType === "amount" ? centsToInput(line.discountValue) : line.discountValue, disabled, onInput: (event) => { const parsed = eurosToCents(event.target.value); line.discountValue = line.discountType === "amount" ? parsed.cents : parsed.value; paint(); } }) : null,
    button("Up", { disabled: disabled || index === 0, onClick: () => move(doc, index, -1) }),
    button("Down", { disabled: disabled || index === doc.lines.length - 1, onClick: () => move(doc, index, 1) }),
    button("Remove line", { disabled, onClick: () => { doc.lines.splice(index, 1); if (!doc.lines.length) doc.lines.push({ id: uid(), description: "", quantity: 1, unit: "", unitPriceCents: 0, vatRate: 0, discountType: "none", discountValue: 0 }); full(); } }),
  );
}

function move(doc, index, direction) {
  const target = index + direction;
  const [line] = doc.lines.splice(index, 1);
  doc.lines.splice(target, 0, line);
  full();
}

function discountEditor(doc, disabled) {
  return h("fieldset", { class: "card" },
    h("legend", null, "Document discount"),
    h("select", { "aria-label": "Document discount type", disabled, value: doc.discount?.type || "none", onChange: (event) => { doc.discount.type = event.target.value; full(); } },
      [["none", "None"], ["percent", "Percent"], ["amount", "Euro amount"]].map(([value, label]) => h("option", { value, selected: (doc.discount?.type || "none") === value }, label))),
    doc.discount?.type && doc.discount.type !== "none" ? h("input", {
      "aria-label": "Document discount value",
      inputmode: "decimal",
      value: doc.discount.type === "amount" ? centsToInput(doc.discount.value) : doc.discount.value,
      disabled,
      onInput: (event) => {
        const parsed = eurosToCents(event.target.value);
        doc.discount.value = doc.discount.type === "amount" ? parsed.cents : parsed.value;
        paint();
      },
    }) : null,
  );
}

function paymentForm(doc) {
  const draft = { date: todayISO(), euros: "", method: "bank transfer" };
  return h("form", { class: "card", onSubmit: (event) => {
    event.preventDefault();
    const parsed = eurosToCents(draft.euros);
    if (!parsed.ok) { notify(parsed.error); return; }
    recordPayment(doc.id, { date: draft.date, amountCents: parsed.cents, method: draft.method }).then(() => notify("Payment recorded.")).catch((error) => notify(error.message));
  } },
    h("h2", null, "Record payment"),
    field("pay-date", "Date", h("input", { id: "pay-date", type: "date", value: draft.date, onInput: (event) => { draft.date = event.target.value; } })),
    field("pay-amount", "Amount (euro)", h("input", { id: "pay-amount", inputmode: "decimal", onInput: (event) => { draft.euros = event.target.value; } })),
    field("pay-method", "Method", h("select", { id: "pay-method", onChange: (event) => { draft.method = event.target.value; } }, PAYMENT_METHODS.map((method) => h("option", { value: method }, method)))),
    h("button", { type: "submit", class: "primary", disabled: state.demo }, "Record payment"),
    h("ul", null, (doc.payments || []).map((payment) => h("li", null, `${formatDate(payment.date)} · ${formatMoney(payment.amountCents, { symbol: state.settings?.currencySymbol })} · ${payment.method}`))),
  );
}

function voidForm(doc) {
  let reason = "";
  return h("form", { class: "card", onSubmit: (event) => { event.preventDefault(); voidInvoice(doc.id, reason).then(() => { state.modal = null; notify("Invoice voided. The number is kept."); }).catch((error) => notify(error.message)); } },
    field("void-reason", "Reason for voiding", h("textarea", { id: "void-reason", onInput: (event) => { reason = event.target.value; } })),
    h("button", { type: "submit", class: "danger" }, "Void invoice"),
  );
}

async function previewPdf(doc) {
  const { pdfBlob, buildPdfModel, pdfFilename } = await import("../pdf.js");
  const blob = await pdfBlob(buildPdfModel(doc, state.settings, { demo: state.demo, logo: state.logo }));
  if (state.previewUrl) URL.revokeObjectURL(state.previewUrl);
  state.previewUrl = URL.createObjectURL(blob);
  state.previewName = pdfFilename(doc);
  full();
}

async function downloadPdf(doc) {
  if (!guardWrite()) return;
  const { pdfBlob, buildPdfModel, pdfFilename } = await import("../pdf.js");
  const blob = await pdfBlob(buildPdfModel(doc, state.settings, { demo: false, logo: state.logo }));
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = pdfFilename(doc);
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

async function sharePdf(doc) {
  if (!guardWrite()) return;
  const { pdfBlob, buildPdfModel, pdfFilename } = await import("../pdf.js");
  const filename = pdfFilename(doc);
  const blob = await pdfBlob(buildPdfModel(doc, state.settings, { demo: false, logo: state.logo }));
  const file = new File([blob], filename, { type: "application/pdf" });
  if (navigator.canShare?.({ files: [file] })) {
    await navigator.share({ files: [file], title: filename });
    return;
  }
  await downloadPdf(doc);
}

function copyReminder(doc) {
  const template = state.templates.find((item) => item.id === "tpl-reminder") || state.templates.find((item) => item.category === "payment");
  const text = fillTemplate(template?.text || "Invoice [Number] for [Balance] was due on [Due].", {
    Name: doc.customer?.name || "",
    Number: doc.number || "",
    Balance: formatMoney(balanceCents(doc), { symbol: state.settings?.currencySymbol }),
    Due: formatDate(doc.dueDate),
  });
  navigator.clipboard?.writeText(text).then(() => notify("Reminder copied.")).catch(() => notify(text));
}
