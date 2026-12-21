import { defaultSettings } from "./defaults.js";
import { priceDocument } from "./docs.js";
import { uid } from "./money.js";

function hasClaimWording(text) {
  const value = String(text || "").toLowerCase();
  return value.includes("insur" + "ed") || value.includes("guaran" + "teed");
}

function parseLooseDate(value) {
  if (!value) return new Date().toISOString();
  const text = String(value).trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) {
    const date = new Date(text);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  const match = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
  if (match) return new Date(Number(match[3]), Number(match[2]) - 1, Number(match[1])).toISOString();
  const parsed = Date.parse(text);
  if (!Number.isNaN(parsed)) return new Date(parsed).toISOString();
  return new Date().toISOString();
}

function eurosToCents(value) {
  const number = Number(value);
  if (!Number.isFinite(number)) return 0;
  return Math.round(number * 100);
}

function vatPercent(rate) {
  const number = Number(rate);
  if (!Number.isFinite(number) || number <= 0) return 0;
  if (number <= 1) return Math.round(number * 1000) / 10;
  return number;
}

export function mapV1(raw, basePricebook) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    throw new Error("That file is not a v1 export. Nothing was changed.");
  }
  const known = ["ecc_leads", "ecc_rates", "ecc_docs", "ecc_company"].some((key) => key in raw);
  if (!known) {
    throw new Error("That file does not contain v1 data. Nothing was changed.");
  }
  const settings = defaultSettings();
  const company = raw.ecc_company || {};
  settings.businessName = company.name || "";
  settings.address = company.addr || "";
  settings.phone = company.phone || "";
  settings.email = company.email || "";
  settings.website = company.web || "";
  settings.vatNumber = company.vat || "";
  settings.vatRegistered = Boolean(company.vat);
  settings.companyNumber = company.reg || "";
  settings.iban = company.bank || "";
  settings.bankOnInvoices = Boolean(company.bank);
  settings.quoteFooter = hasClaimWording(company.footer) ? "" : (company.footer || "");
  settings.invoiceFooter = settings.quoteFooter;
  settings.setupComplete = Boolean(settings.businessName);
  settings.dataChangedAt = new Date().toISOString();

  const pricebook = structuredClone(basePricebook);
  const rates = raw.ecc_rates || {};
  const byId = new Map((pricebook.jobs || []).map((job) => [job.id, job]));
  for (const [id, rate] of Object.entries(rates)) {
    if (!rate || typeof rate !== "object") continue;
    const existing = byId.get(id);
    const mapped = {
      id,
      group: existing?.group || "Imported",
      label: rate.label || existing?.label || id,
      smallCents: eurosToCents(rate.small),
      mediumCents: eurosToCents(rate.medium),
      largeCents: eurosToCents(rate.large),
      unitNote: existing?.unitNote || "",
      calculator: existing?.calculator || null,
      sample: false,
      updatedAt: settings.dataChangedAt,
    };
    if (existing) Object.assign(existing, mapped);
    else pricebook.jobs.push(mapped);
  }

  const leads = (Array.isArray(raw.ecc_leads) ? raw.ecc_leads : []).map((lead, index) => ({
    id: `v1-lead-${index}-${lead?.name || "lead"}`.replace(/\s+/g, "-").slice(0, 80),
    source: lead?.source || "direct",
    name: lead?.name || "Unknown",
    phone: lead?.phone || "",
    email: "",
    jobType: lead?.jobtype || lead?.jobType || "",
    location: lead?.location || "",
    quoteCents: eurosToCents(lead?.quote),
    notes: lead?.notes || "",
    priority: lead?.priority || "normal",
    status: ["new", "quoted", "won", "lost", "follow-up"].includes(lead?.status) ? lead.status : "new",
    followUpDate: "",
    createdAt: parseLooseDate(lead?.date),
    updatedAt: parseLooseDate(lead?.date),
  }));

  const documents = (Array.isArray(raw.ecc_docs) ? raw.ecc_docs : []).map((doc) => {
    const type = doc?.type === "invoice" ? "invoice" : "quote";
    const rate = vatPercent(doc?.vatRate);
    const lines = (doc?.items || []).map((item) => ({
      id: uid(),
      description: item?.desc || "",
      quantity: Number(item?.qty) || 0,
      unit: "",
      unitPriceCents: eurosToCents(item?.rate),
      vatRate: rate,
      discountType: "none",
      discountValue: 0,
    }));
    const footer = hasClaimWording(doc?.footer) ? "" : (doc?.footer || "");
    const next = {
      id: `v1-doc-${doc?.id || uid()}`,
      type,
      status: type === "quote" ? "sent" : "issued",
      number: doc?.num || null,
      locked: type === "invoice",
      customer: {
        name: doc?.name || "",
        address: doc?.addr || "",
        eircode: "",
        phone: doc?.phone || "",
        email: doc?.email || "",
        siteAddress: "",
      },
      jobDescription: doc?.desc || "",
      notes: "",
      lines,
      discount: { type: "none", value: 0 },
      vatReverseCharge: false,
      issueDate: String(doc?.date || "").slice(0, 10),
      validUntil: "",
      dueDate: String(doc?.due || "").slice(0, 10),
      paymentTerms: "custom",
      paymentTermsCustom: doc?.terms || "",
      depositPercent: 0,
      footer,
      leadId: null,
      quoteId: null,
      invoiceKind: "full",
      voidReason: "",
      payments: [],
      createdAt: parseLooseDate(doc?.date),
      updatedAt: parseLooseDate(doc?.date),
    };
    if (type === "invoice" && doc?.status === "paid") {
      const total = priceDocument(next).totalCents;
      if (total > 0) {
        next.payments.push({
          id: uid(),
          date: next.issueDate || new Date().toISOString().slice(0, 10),
          amountCents: total,
          method: "other",
        });
      }
    }
    return next;
  });

  return { settings, pricebook, leads, documents };
}
