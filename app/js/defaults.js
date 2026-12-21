import { addDays, todayISO, uid } from "./money.js";

export const SCHEMA_VERSION = 1;

export const TERMS_HINT = "Add your own terms, e.g. warranty or insurance details (your responsibility)";

export const VAT_PRESETS = [0, 9, 13.5, 23];

export const PAYMENT_TERM_OPTIONS = [
  ["receipt", "Due on receipt"],
  ["7", "7 days"],
  ["14", "14 days"],
  ["30", "30 days"],
  ["deposit", "Deposit, then balance"],
  ["stage", "Stage payments"],
  ["custom", "Custom"],
];

export function defaultLeadSources() {
  return [
    ["facebook", "Facebook"],
    ["marketplace", "Marketplace"],
    ["donedeal", "DoneDeal"],
    ["myhome", "MyHome"],
    ["instagram", "Instagram"],
    ["tiktok", "TikTok"],
    ["adverts", "Adverts"],
    ["boards", "Boards.ie"],
    ["gumtree", "Gumtree"],
    ["twitter", "Twitter/X"],
    ["referral", "Referral"],
    ["direct", "Direct"],
  ].map(([id, label]) => ({ id, label }));
}

export function defaultNumberFormat(prefix) {
  return { prefix, includeYear: true, padding: 4, resetYearly: false };
}

/** Terms and footer fields start empty. Buyers write their own wording. */
export function defaultSettings() {
  return {
    setupComplete: false,
    businessName: "",
    contactName: "",
    phone: "",
    email: "",
    address: "",
    website: "",
    companyNumber: "",
    iban: "",
    bic: "",
    bankOnInvoices: false,
    accentColor: "#0f766e",
    currency: "EUR",
    currencySymbol: "€",
    vatRegistered: false,
    vatNumber: "",
    defaultVatRate: 13.5,
    quoteValidityDays: 30,
    paymentTerms: "14",
    paymentTermsCustom: "",
    defaultDepositPercent: 30,
    quoteFooter: "",
    invoiceFooter: "",
    quoteNumber: defaultNumberFormat("Q"),
    invoiceNumber: defaultNumberFormat("INV"),
    leadSources: defaultLeadSources(),
    pricebookReviewed: false,
    lastExportAt: null,
    dataChangedAt: null,
  };
}

export function demoSettings() {
  return {
    ...defaultSettings(),
    setupComplete: true,
    businessName: "Sample Roofing",
    contactName: "Seán Sample",
    address: "1 Sample Road\nSampletown",
    email: "sample@example.com",
    vatRegistered: true,
    vatNumber: "IE0000000S",
    defaultVatRate: 13.5,
    quoteFooter: "",
    invoiceFooter: "",
    pricebookReviewed: false,
  };
}

function shift(today, offset) {
  if (offset == null) return "";
  return addDays(today, offset);
}

export function materialiseSample(pack, pricebook, today = todayISO()) {
  const year = today.slice(0, 4);
  const leads = (pack.leads || []).map((lead) => ({
    id: lead.id,
    source: lead.source,
    name: lead.name,
    phone: lead.phone || "",
    email: lead.email || "",
    jobType: lead.jobType || "",
    location: lead.location || "",
    quoteCents: lead.quoteCents || 0,
    notes: lead.notes || "",
    priority: lead.priority || "normal",
    status: lead.status || "new",
    followUpDate: shift(today, lead.followUpOffset),
    createdAt: `${shift(today, lead.createdOffset)}T09:00:00.000Z`,
    updatedAt: `${shift(today, lead.createdOffset)}T09:00:00.000Z`,
  }));
  const documents = (pack.documents || []).map((doc) => {
    const next = {
      ...doc,
      number: String(doc.number || "").replaceAll("{YEAR}", year),
      issueDate: shift(today, doc.issueOffset),
      validUntil: shift(today, doc.validOffset),
      dueDate: shift(today, doc.dueOffset),
      footer: doc.footer || "",
      payments: (doc.payments || []).map((payment) => ({
        id: payment.id || uid(),
        date: shift(today, payment.dateOffset),
        amountCents: payment.amountCents,
        method: payment.method,
      })),
      createdAt: `${shift(today, doc.issueOffset)}T09:00:00.000Z`,
      updatedAt: `${shift(today, doc.issueOffset)}T09:00:00.000Z`,
    };
    delete next.issueOffset;
    delete next.validOffset;
    delete next.dueOffset;
    return next;
  });
  const opportunities = (pack.opportunities || []).map((item) => ({
    id: item.id,
    reference: item.reference || "",
    address: item.address || "",
    note: item.note || "",
    createdAt: `${shift(today, item.createdOffset)}T09:00:00.000Z`,
    updatedAt: `${shift(today, item.createdOffset)}T09:00:00.000Z`,
  }));
  return {
    settings: demoSettings(),
    pricebook: structuredClone(pricebook),
    leads,
    documents,
    templates: structuredClone(pack.templates || []),
    opportunities,
    counters: {
      quote: { seq: 2, year: Number(year) },
      invoice: { seq: 3, year: Number(year) },
    },
    logo: null,
  };
}

export function freshTemplates(pack) {
  return structuredClone(pack?.templates || []).map((template) => ({
    ...template,
    sample: false,
    updatedAt: new Date().toISOString(),
  }));
}
