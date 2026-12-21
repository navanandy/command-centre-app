import { depositCents, netForGross, priceDocument, priceLines } from "./calc.js";
import { addDays, todayISO, uid } from "./money.js";
import { statusAssignsNumber } from "./numbering.js";

export const PAYMENT_METHODS = ["cash", "bank transfer", "card", "cheque", "other"];

export const REVERSE_CHARGE_NOTE = "VAT reverse charge applies. The recipient accounts for the VAT.";

export function paymentTermsText(doc, settings) {
  const key = doc?.paymentTerms || settings?.paymentTerms || "14";
  const deposit = doc?.depositPercent ?? settings?.defaultDepositPercent ?? 0;
  const custom = doc?.paymentTermsCustom || settings?.paymentTermsCustom || "";
  if (key === "receipt") return "Due on receipt.";
  if (key === "7") return "Due within 7 days.";
  if (key === "14") return "Due within 14 days.";
  if (key === "30") return "Due within 30 days.";
  if (key === "deposit") return `A deposit of ${deposit}% is due to confirm the job. The balance is due when the work is finished.`;
  if (key === "stage") return custom || "Stage payments as agreed.";
  if (key === "custom") return custom || "";
  return "";
}

export function dueDateFromTerms(issueDate, terms) {
  const days = { receipt: 0, "7": 7, "14": 14, "30": 30, deposit: 0, stage: 14, custom: 14 }[terms];
  return addDays(issueDate, days ?? 14);
}

export function blankLine(settings) {
  return {
    id: uid(),
    description: "",
    quantity: 1,
    unit: "",
    unitPriceCents: 0,
    vatRate: settings?.vatRegistered ? Number(settings.defaultVatRate ?? 13.5) : 0,
    discountType: "none",
    discountValue: 0,
  };
}

export function blankDocument(type, settings, today = todayISO()) {
  const days = Number(settings?.quoteValidityDays ?? 30);
  const terms = settings?.paymentTerms || "14";
  return {
    id: uid(),
    type: type === "invoice" ? "invoice" : "quote",
    status: "draft",
    number: null,
    locked: false,
    customer: { name: "", address: "", eircode: "", phone: "", email: "", siteAddress: "" },
    jobDescription: "",
    notes: "",
    lines: [blankLine(settings)],
    discount: { type: "none", value: 0 },
    vatReverseCharge: false,
    issueDate: today,
    validUntil: addDays(today, days),
    dueDate: dueDateFromTerms(today, terms),
    paymentTerms: terms,
    paymentTermsCustom: settings?.paymentTermsCustom || "",
    depositPercent: Number(settings?.defaultDepositPercent ?? 0),
    footer: type === "invoice" ? (settings?.invoiceFooter || "") : (settings?.quoteFooter || ""),
    leadId: null,
    quoteId: null,
    invoiceKind: "full",
    voidReason: "",
    payments: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export function paidCents(doc) {
  return (doc?.payments || []).reduce((sum, payment) => sum + (Math.round(Number(payment.amountCents)) || 0), 0);
}

export function balanceCents(doc) {
  return Math.max(0, priceDocument(doc).totalCents - paidCents(doc));
}

export function effectiveStatus(doc, today) {
  if (!doc) return "draft";
  if (doc.status === "void" || doc.status === "draft") return doc.status;
  if (doc.type === "quote") {
    if (["accepted", "declined", "converted"].includes(doc.status)) return doc.status;
    if (doc.validUntil && doc.validUntil < today && (doc.status === "sent" || doc.status === "expired")) return "expired";
    return doc.status || "draft";
  }
  const balance = balanceCents(doc);
  const paid = paidCents(doc);
  const total = priceDocument(doc).totalCents;
  if (total > 0 && balance <= 0) return "paid";
  if (doc.dueDate && doc.dueDate < today && balance > 0) return "overdue";
  if (paid > 0 && balance > 0) return "part-paid";
  return "issued";
}

export function outstandingCents(documents, today) {
  return (documents || []).reduce((sum, doc) => {
    if (doc.type !== "invoice") return sum;
    const status = effectiveStatus(doc, today);
    if (status === "draft" || status === "void") return sum;
    return sum + balanceCents(doc);
  }, 0);
}

export function inPeriod(iso, today, period) {
  if (period === "all" || !period) return true;
  if (!iso) return false;
  const day = String(iso).slice(0, 10);
  if (period === "year") return day.slice(0, 4) === today.slice(0, 4);
  if (period === "month") return day.slice(0, 7) === today.slice(0, 7);
  return true;
}

export function revenueSummary(documents, today, period = "all") {
  const summary = { quotedCents: 0, invoicedCents: 0, paidCents: 0, outstandingCents: 0 };
  for (const doc of documents || []) {
    const date = doc.issueDate || String(doc.createdAt || "").slice(0, 10);
    if (!inPeriod(date, today, period)) continue;
    const status = effectiveStatus(doc, today);
    if (doc.type === "quote") {
      if (["draft", "declined", "expired"].includes(status)) continue;
      summary.quotedCents += priceDocument(doc).totalCents;
    } else if (doc.type === "invoice") {
      if (status === "draft" || status === "void") continue;
      summary.invoicedCents += priceDocument(doc).totalCents;
      summary.paidCents += paidCents(doc);
      summary.outstandingCents += balanceCents(doc);
    }
  }
  return summary;
}

export function applyPayment(doc, payment, today) {
  if (doc.type !== "invoice") throw new Error("Payments are recorded on invoices.");
  const status = effectiveStatus(doc, today);
  if (status === "draft" || status === "void") throw new Error("This invoice cannot take a payment.");
  const amount = Math.round(Number(payment.amountCents) || 0);
  if (amount <= 0) throw new Error("Enter a payment amount greater than zero.");
  const balance = balanceCents(doc);
  if (amount > balance) throw new Error("That amount is more than the balance.");
  if (!payment.date) throw new Error("Enter the payment date.");
  if (!PAYMENT_METHODS.includes(payment.method)) throw new Error("Choose a payment method.");
  const next = structuredClone(doc);
  next.payments = [...(next.payments || []), {
    id: payment.id || uid(),
    date: payment.date,
    amountCents: amount,
    method: payment.method,
  }];
  next.updatedAt = new Date().toISOString();
  next.status = effectiveStatus(next, today);
  return next;
}

export function linesForGross(quote, grossCents, label) {
  const totals = priceDocument(quote);
  const groups = new Map();
  for (const line of totals.lines) {
    const rate = quote.vatReverseCharge ? 0 : Number(line.vatRate) || 0;
    groups.set(rate, (groups.get(rate) || 0) + line.totalCents);
  }
  const entries = [...groups.entries()];
  const grand = totals.totalCents || 0;
  const portion = Math.max(0, Math.min(grand, Math.round(Number(grossCents) || 0)));
  if (!entries.length || grand <= 0) {
    return [{
      id: uid(),
      description: label,
      quantity: 1,
      unit: "",
      unitPriceCents: portion,
      vatRate: 0,
      discountType: "none",
      discountValue: 0,
    }];
  }
  let allocated = 0;
  return entries.map(([rate, groupTotal], index) => {
    const share = index === entries.length - 1 ? portion - allocated : Math.round(portion * groupTotal / grand);
    if (index !== entries.length - 1) allocated += share;
    const safeRate = quote.vatReverseCharge ? 0 : rate;
    return {
      id: uid(),
      description: entries.length > 1 ? `${label} (${rate}% VAT)` : label,
      quantity: 1,
      unit: "",
      unitPriceCents: netForGross(share, safeRate),
      vatRate: safeRate,
      discountType: "none",
      discountValue: 0,
    };
  });
}

export function linkedInvoices(documents, quoteId) {
  return (documents || []).filter((doc) => doc.quoteId === quoteId && doc.type === "invoice" && doc.status !== "void");
}

export function conversionPlan(quote, documents, options) {
  if (!quote || quote.type !== "quote") throw new Error("Choose a quote to convert.");
  const status = effectiveStatus(quote, options.today);
  if (!["sent", "accepted", "converted"].includes(status)) {
    throw new Error("Send or accept the quote before creating an invoice.");
  }
  const kind = options.kind || "full";
  const existing = linkedInvoices(documents, quote.id).filter((doc) => doc.status !== "draft");
  const fullExists = existing.some((doc) => doc.invoiceKind === "full");
  if (kind === "full" && existing.length) {
    throw new Error("This quote already has an invoice. Create a balance invoice if money is still due.");
  }
  if (kind !== "full" && fullExists) {
    throw new Error("A full invoice already covers this quote.");
  }
  const totals = priceDocument(quote);
  const already = existing.reduce((sum, doc) => sum + priceDocument(doc).totalCents, 0);
  let lines;
  if (kind === "deposit") {
    const gross = options.depositCents != null
      ? Math.round(options.depositCents)
      : depositCents(totals.totalCents, options.depositPercent ?? quote.depositPercent ?? 0);
    if (gross <= 0) throw new Error("Enter a deposit greater than zero.");
    lines = linesForGross(quote, gross, `Deposit for ${quote.number || "quote"}`);
  } else if (kind === "balance") {
    const remain = Math.max(0, totals.totalCents - already);
    if (remain <= 0) throw new Error("There is no balance left to invoice.");
    lines = linesForGross(quote, remain, `Balance for ${quote.number || "quote"}`);
  } else {
    lines = (quote.lines || []).map((line) => ({ ...line, id: uid() }));
  }
  const invoice = {
    id: options.id || uid(),
    type: "invoice",
    status: "issued",
    number: options.number,
    locked: true,
    customer: structuredClone(quote.customer),
    jobDescription: quote.jobDescription || "",
    notes: quote.notes || "",
    lines,
    discount: kind === "full" ? structuredClone(quote.discount || { type: "none", value: 0 }) : { type: "none", value: 0 },
    vatReverseCharge: Boolean(quote.vatReverseCharge),
    issueDate: options.issueDate,
    validUntil: options.issueDate,
    dueDate: options.dueDate,
    paymentTerms: quote.paymentTerms,
    paymentTermsCustom: quote.paymentTermsCustom || "",
    depositPercent: 0,
    footer: options.footer ?? "",
    leadId: quote.leadId || null,
    quoteId: quote.id,
    invoiceKind: kind,
    voidReason: "",
    payments: [],
    createdAt: options.now,
    updatedAt: options.now,
  };
  return {
    invoice,
    quoteStatus: "converted",
    leadId: quote.leadId || null,
  };
}

export function prepareForSave(doc, status) {
  const next = structuredClone(doc);
  next.status = status || next.status || "draft";
  next.updatedAt = new Date().toISOString();
  if (!next.createdAt) next.createdAt = next.updatedAt;
  if (next.type === "invoice" && statusAssignsNumber(next.status)) next.locked = true;
  return next;
}

export function assertEditable(doc) {
  if (doc?.type === "invoice" && doc.locked) {
    throw new Error("This invoice is locked because it has been issued. Record a payment or void it.");
  }
}

export function voidDocument(doc, reason) {
  if (!doc.number && doc.status === "draft") {
    throw new Error("Delete this draft instead. Void is for documents that already have a number.");
  }
  const text = String(reason || "").trim();
  if (!text) throw new Error("Enter a reason for the void.");
  const next = structuredClone(doc);
  next.status = "void";
  next.voidReason = text;
  next.updatedAt = new Date().toISOString();
  return next;
}

export function fillTemplate(text, vars) {
  return String(text || "").replace(/\[([^\]]+)\]/g, (match, key) => (
    Object.prototype.hasOwnProperty.call(vars, key) && vars[key] != null && vars[key] !== "" ? String(vars[key]) : match
  ));
}

export { priceLines, priceDocument };
