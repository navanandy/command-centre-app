import { balanceCents, paidCents, paymentTermsText, priceDocument, REVERSE_CHARGE_NOTE } from "../docs.js";
import { h } from "../dom.js";
import { formatDate, formatMoney } from "../money.js";

function money(cents, settings) {
  return formatMoney(cents, { currency: settings?.currency || "EUR", symbol: settings?.currencySymbol });
}

export function renderPreview(doc, settings, { demo = false, logo = null } = {}) {
  const totals = priceDocument(doc);
  const paid = paidCents(doc);
  const balance = balanceCents(doc);
  const customer = doc.customer || {};
  const sheet = h("article", { class: `sheet${demo ? " is-demo" : ""}`, id: "quote-preview" });
  if (demo) sheet.append(h("p", { class: "watermark" }, "DEMO"));
  const head = h("header", { class: "sheet-head" });
  const brand = h("div", null);
  if (logo?.dataUrl) brand.append(h("img", { src: logo.dataUrl, alt: "", class: "sheet-logo" }));
  brand.append(h("p", { class: "sheet-business" }, settings?.businessName || "Your business"));
  for (const line of [settings?.contactName, settings?.address, [settings?.phone, settings?.email].filter(Boolean).join(" · "), settings?.website].flatMap((item) => String(item || "").split("\n")).filter(Boolean)) {
    brand.append(h("p", null, line));
  }
  if (settings?.vatRegistered && settings.vatNumber) brand.append(h("p", null, `VAT ${settings.vatNumber}`));
  if (settings?.companyNumber) brand.append(h("p", null, `Company no. ${settings.companyNumber}`));
  const meta = h("div", { class: "sheet-meta" },
    h("p", { class: "sheet-title" }, doc.type === "invoice" ? "Invoice" : "Quote"),
    h("p", null, doc.number || "Draft — number assigned when sent"),
    doc.issueDate ? h("p", null, `Date ${formatDate(doc.issueDate)}`) : null,
    doc.type === "quote" && doc.validUntil ? h("p", null, `Valid until ${formatDate(doc.validUntil)}`) : null,
    doc.type === "invoice" && doc.dueDate ? h("p", null, `Due ${formatDate(doc.dueDate)}`) : null,
  );
  head.append(brand, meta);
  sheet.append(head);
  sheet.append(h("h3", null, "Customer"));
  sheet.append(h("p", null, customer.name || "Customer"));
  if (customer.address) sheet.append(h("p", { class: "pre" }, customer.address));
  if (customer.eircode) sheet.append(h("p", null, customer.eircode));
  const contact = [customer.phone, customer.email].filter(Boolean).join(" · ");
  if (contact) sheet.append(h("p", null, contact));
  if (customer.siteAddress) sheet.append(h("p", null, `Site: ${customer.siteAddress}`));
  if (doc.jobDescription) {
    sheet.append(h("h3", null, "Work"));
    sheet.append(h("p", { class: "pre" }, doc.jobDescription));
  }
  const table = h("table", null,
    h("thead", null, h("tr", null, ["Description", "Qty", "Unit", "Price", "VAT", "Amount"].map((label) => h("th", { scope: "col" }, label)))),
  );
  const body = h("tbody");
  for (const line of totals.lines) {
    body.append(h("tr", null,
      h("td", null, line.description || "—"),
      h("td", null, String(line.quantity)),
      h("td", null, line.unit || ""),
      h("td", null, money(line.unitPriceCents, settings)),
      h("td", null, `${line.vatRate}%`),
      h("td", null, money(line.netCents, settings)),
    ));
  }
  table.append(body);
  sheet.append(table);
  const list = h("dl", { class: "totals" });
  const add = (label, value) => list.append(h("dt", null, label), h("dd", null, value));
  add("Subtotal", money(totals.netCents, settings));
  if (totals.discountCents) add("Discounts", money(totals.discountCents, settings));
  for (const vat of totals.vatByRate) add(`VAT ${vat.rate}%`, money(vat.amountCents, settings));
  add("Total", money(totals.totalCents, settings));
  if (doc.type === "quote" && Number(doc.depositPercent) > 0) {
    add(`Deposit ${doc.depositPercent}%`, money(Math.round(totals.totalCents * Number(doc.depositPercent) / 100), settings));
    add("Balance after deposit", money(totals.totalCents - Math.round(totals.totalCents * Number(doc.depositPercent) / 100), settings));
  }
  if (doc.type === "invoice") {
    add("Paid", money(paid, settings));
    add("Balance", money(balance, settings));
  }
  sheet.append(list);
  const terms = paymentTermsText(doc, settings);
  if (terms) sheet.append(h("p", null, terms));
  if (doc.vatReverseCharge) sheet.append(h("p", null, REVERSE_CHARGE_NOTE));
  if (doc.type === "invoice" && settings?.bankOnInvoices && (settings.iban || settings.bic)) {
    sheet.append(h("p", null, ["Bank", settings.iban, settings.bic ? `BIC ${settings.bic}` : ""].filter(Boolean).join(" · ")));
  }
  if (doc.footer) sheet.append(h("p", { class: "pre" }, doc.footer));
  if (doc.notes) sheet.append(h("p", { class: "pre" }, doc.notes));
  if (doc.voidReason) sheet.append(h("p", null, `Voided: ${doc.voidReason}`));
  return sheet;
}
