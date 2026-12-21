import { APP_CONFIG } from "../../config.js";
import { applyImport, buildBackup, parseBackup } from "./backup.js";
import * as db from "./db.js";
import { defaultSettings, demoSettings, freshTemplates, materialiseSample } from "./defaults.js";
import { blankDocument, conversionPlan, dueDateFromTerms, prepareForSave, voidDocument } from "./docs.js";
import { applyPayment } from "./docs.js";
import { base64ToBytes, loadNacl, verifyLicenceKey } from "./licence.js";
import { clone, todayISO, uid } from "./money.js";
import { defaultCounters, liftCounters, setNextSequence, statusAssignsNumber } from "./numbering.js";
import { emptyPricebook } from "./pricebook.js";
import { mapV1 } from "./v1import.js";

export const state = {
  booted: false,
  demo: true,
  bootError: "",
  settings: null,
  pricebook: null,
  leads: [],
  documents: [],
  templates: [],
  opportunities: [],
  counters: null,
  licence: null,
  logo: null,
  showSetup: false,
  setupStep: 0,
  setupDraft: null,
  setupLogo: null,
  setupPriceChoice: "sample",
  modal: null,
  toast: "",
  updateReady: false,
  swReg: null,
  installEvent: null,
  backupBanner: false,
  pricer: null,
  moreOpen: false,
  editor: null,
  editorToken: "",
  filters: { leads: "all", leadQuery: "", docs: "all", docQuery: "", revenue: "all", templates: "all" },
};

const listeners = new Set();
let toastTimer = 0;
let samplesPromise = null;

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function emit() {
  for (const fn of listeners) fn();
}

export function notify(message) {
  state.toast = message;
  emit();
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    state.toast = "";
    emit();
  }, 2800);
}

export function navigate(path) {
  const next = `#/${path.replace(/^#\/?/, "")}`;
  if (location.hash === next) emit();
  else location.hash = next;
}

export function guardWrite() {
  if (!state.demo) return true;
  state.modal = { name: "unlock", error: "" };
  emit();
  return false;
}

function publicKey() {
  return base64ToBytes(APP_CONFIG.publicKey);
}

async function loadSampleFiles() {
  if (!samplesPromise) {
    samplesPromise = Promise.all([
      fetch(new URL("../data/sample-pricebook.json", import.meta.url)).then((response) => response.json()),
      fetch(new URL("../data/sample-data.json", import.meta.url)).then((response) => response.json()),
    ]).then(([book, pack]) => ({ book, pack }));
  }
  return samplesPromise;
}

export async function getSamplePricebook() {
  const { book } = await loadSampleFiles();
  return clone(book);
}

function refreshBanner() {
  if (state.demo || !state.settings?.dataChangedAt) {
    state.backupBanner = false;
    return;
  }
  const changed = state.settings.dataChangedAt;
  const last = state.settings.lastExportAt;
  const fortnight = 14 * 24 * 60 * 60 * 1000;
  if (!last) {
    state.backupBanner = Date.now() - new Date(changed).getTime() > fortnight;
    return;
  }
  state.backupBanner = Date.now() - new Date(last).getTime() > fortnight && changed > last;
}

async function touch() {
  if (!state.settings) return;
  state.settings.dataChangedAt = new Date().toISOString();
  await db.setMeta("settings", state.settings);
  refreshBanner();
  try { await navigator.storage?.persist?.(); } catch { /* optional */ }
}

function freshPricer(book) {
  const selected = {};
  const percents = {};
  for (const addon of book?.addons || []) {
    if (addon.defaultOn) selected[addon.id] = true;
    if (addon.kind === "percent") percents[addon.id] = addon.percent;
  }
  return {
    jobId: "",
    size: "medium",
    customSqm: "",
    slateCount: "500",
    slatePrice: ((book?.calculators?.slate?.pricePerSlateCents || 0) / 100).toFixed(2),
    flatSqm: "20",
    flatRate: ((book?.calculators?.flat?.ratePerM2Cents || 0) / 100).toFixed(2),
    gardenSqm: "20",
    gardenType: "block",
    tradeDays: "1",
    labourDays: "0",
    crew: "1",
    selected,
    percents,
    calcExtras: {},
    customLabel: "",
    customEuros: "",
    notes: "",
    siteFound: "",
    siteRows: [{ id: uid(), description: "", euros: "" }],
    jobQuery: "",
    jobGroup: "all",
    sizeChoice: "medium",
  };
}

async function loadLive() {
  state.settings = (await db.getMeta("settings")) || defaultSettings();
  state.pricebook = (await db.getMeta("pricebook")) || emptyPricebook();
  state.counters = (await db.getMeta("counters")) || defaultCounters(todayISO());
  state.logo = await db.getMeta("logo");
  state.leads = await db.getAll("leads");
  state.documents = await db.getAll("documents");
  state.templates = await db.getAll("templates");
  state.opportunities = await db.getAll("opportunities");
  state.pricer = freshPricer(state.pricebook);
}

export async function boot() {
  try {
    await db.openDb();
    const stored = await db.getMeta("licence");
    let checked = { ok: false };
    if (stored?.key) {
      await loadNacl();
      checked = verifyLicenceKey(stored.key, publicKey());
    }
    if (checked.ok) {
      state.demo = false;
      state.licence = { key: stored.key, ...checked.payload };
      await loadLive();
      state.showSetup = !state.settings.setupComplete;
      state.setupStep = 1;
      state.setupDraft = clone(state.settings);
      state.setupLogo = state.logo;
      refreshBanner();
      state.booted = true;
      emit();
      return;
    }
    state.demo = true;
    state.licence = null;
    state.settings = demoSettings();
    state.showSetup = sessionStorage.getItem("cc-demo-entered") !== "1";
    state.setupStep = 0;
    state.booted = true;
    emit();
    const { book, pack } = await loadSampleFiles();
    if (!state.demo) return;
    const keepWizard = state.showSetup;
    const demo = materialiseSample(pack, book, todayISO());
    Object.assign(state, demo);
    state.demo = true;
    state.licence = null;
    state.pricer = freshPricer(state.pricebook);
    state.showSetup = keepWizard;
    state.setupStep = keepWizard ? 0 : state.setupStep;
    state.booted = true;
    if (!keepWizard) emit();
    return;
  } catch (error) {
    state.bootError = error?.message || "The app could not open its saved data.";
    state.booted = true;
    emit();
  }
}

export function enterDemo() {
  state.showSetup = false;
  sessionStorage.setItem("cc-demo-entered", "1");
  emit();
}

export function openSetup() {
  state.setupDraft = clone(state.settings || defaultSettings());
  state.setupLogo = state.logo;
  state.setupPriceChoice = state.pricebook?.jobs?.length ? "keep" : "sample";
  state.setupStep = state.demo ? 0 : 1;
  state.showSetup = true;
  emit();
}

export async function finishSetup(draft, logo, priceChoice) {
  const name = String(draft.businessName || "").trim();
  if (!name) throw new Error("Enter a business name to finish setup.");
  const { book, pack } = await loadSampleFiles();
  const settings = { ...defaultSettings(), ...clone(draft), businessName: name, setupComplete: true };
  settings.quoteFooter = settings.quoteFooter || "";
  settings.invoiceFooter = settings.invoiceFooter || "";
  if (!state.demo) {
    state.settings = settings;
    if (!state.pricebook?.jobs?.length && priceChoice !== "keep") {
      state.pricebook = priceChoice === "empty" ? emptyPricebook() : clone(book);
    } else if (priceChoice === "sample") state.pricebook = clone(book);
    else if (priceChoice === "empty") state.pricebook = emptyPricebook();
    if (!state.templates.length) state.templates = freshTemplates(pack);
    state.counters = state.counters || defaultCounters(todayISO());
    state.logo = logo || null;
    state.showSetup = false;
    state.pricer = freshPricer(state.pricebook);
    await db.replaceAll(state);
    await touch();
  }
  state.showSetup = false;
  emit();
}

export async function unlockWithKey(keyText) {
  await loadNacl();
  const result = verifyLicenceKey(keyText, publicKey());
  if (!result.ok) return result;
  const key = keyText.trim();
  if (!state.demo) {
    state.licence = { key, ...result.payload };
    await db.setMeta("licence", { key });
    state.modal = null;
    notify("Licence saved on this device.");
    return { ok: true };
  }
  await db.setMeta("licence", { key });
  await db.clearBusinessData();
  state.demo = false;
  state.licence = { key, ...result.payload };
  state.settings = defaultSettings();
  state.pricebook = emptyPricebook();
  state.leads = [];
  state.documents = [];
  state.templates = [];
  state.opportunities = [];
  state.counters = defaultCounters(todayISO());
  state.logo = null;
  state.pricer = freshPricer(state.pricebook);
  state.modal = null;
  state.showSetup = true;
  state.setupStep = 1;
  state.setupDraft = clone(state.settings);
  state.setupLogo = null;
  state.setupPriceChoice = "sample";
  sessionStorage.setItem("cc-demo-entered", "1");
  emit();
  return { ok: true };
}

export async function saveLead(lead) {
  if (!guardWrite()) return null;
  const name = String(lead.name || "").trim();
  if (!name) throw new Error("Enter a name.");
  const next = {
    ...lead,
    id: lead.id || uid(),
    name,
    quoteCents: Math.round(Number(lead.quoteCents) || 0),
    createdAt: lead.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const index = state.leads.findIndex((item) => item.id === next.id);
  if (index >= 0) state.leads[index] = next;
  else state.leads.unshift(next);
  await db.putRecord("leads", next);
  await touch();
  emit();
  return next;
}

export async function deleteLead(id) {
  if (!guardWrite()) return;
  state.leads = state.leads.filter((lead) => lead.id !== id);
  await db.deleteRecord("leads", id);
  await touch();
  emit();
}

export async function setLeadStatus(id, status) {
  const lead = state.leads.find((item) => item.id === id);
  if (!lead) return;
  await saveLead({ ...lead, status });
}

export async function saveOpportunity(item) {
  if (!guardWrite()) return null;
  const next = {
    ...item,
    id: item.id || uid(),
    createdAt: item.createdAt || new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  const index = state.opportunities.findIndex((row) => row.id === next.id);
  if (index >= 0) state.opportunities[index] = next;
  else state.opportunities.unshift(next);
  await db.putRecord("opportunities", next);
  await touch();
  emit();
  return next;
}

export async function deleteOpportunity(id) {
  if (!guardWrite()) return;
  state.opportunities = state.opportunities.filter((item) => item.id !== id);
  await db.deleteRecord("opportunities", id);
  await touch();
  emit();
}

export function beginDocument(doc, token) {
  state.editor = doc;
  state.editorToken = token || doc.id;
}

export async function saveDocument(doc, status) {
  if (!guardWrite()) return null;
  if (!state.settings?.businessName) throw new Error("Add a business name in setup before saving a document.");
  const previous = state.documents.find((item) => item.id === doc.id);
  if (previous?.type === "invoice" && previous.locked) {
    throw new Error("This invoice is locked because it has been issued. Record a payment or void it.");
  }
  const next = prepareForSave(doc, status);
  if (!String(next.customer?.name || "").trim() && status !== "draft") {
    throw new Error("Enter the customer name.");
  }
  if (!next.number && statusAssignsNumber(next.status)) {
    const kind = next.type === "invoice" ? "invoice" : "quote";
    const format = kind === "invoice" ? state.settings.invoiceNumber : state.settings.quoteNumber;
    const allocated = await db.allocateNumber(kind, format, next.issueDate || todayISO(), state.counters || defaultCounters(todayISO()));
    next.number = allocated.number;
    state.counters = allocated.counter;
    if (next.type === "invoice") next.locked = true;
  }
  const index = state.documents.findIndex((item) => item.id === next.id);
  if (index >= 0) state.documents[index] = next;
  else state.documents.unshift(next);
  await db.putRecord("documents", next);
  if (next.leadId && ["sent", "accepted", "issued"].includes(next.status)) {
    const lead = state.leads.find((item) => item.id === next.leadId);
    if (lead && ["new", "follow-up"].includes(lead.status)) {
      lead.status = "quoted";
      lead.updatedAt = new Date().toISOString();
      await db.putRecord("leads", lead);
    }
  }
  state.editor = next;
  await touch();
  emit();
  return next;
}

export async function deleteDocument(id) {
  if (!guardWrite()) return;
  const doc = state.documents.find((item) => item.id === id);
  if (!doc) return;
  if (doc.number) throw new Error("Void a numbered document so its number is kept. Only drafts can be deleted.");
  state.documents = state.documents.filter((item) => item.id !== id);
  await db.deleteRecord("documents", id);
  await touch();
  emit();
}

export async function recordPayment(docId, payment) {
  if (!guardWrite()) return null;
  const doc = state.documents.find((item) => item.id === docId);
  const next = applyPayment(doc, payment, todayISO());
  const index = state.documents.findIndex((item) => item.id === docId);
  state.documents[index] = next;
  await db.putRecord("documents", next);
  if (state.editor?.id === docId) state.editor = clone(next);
  await touch();
  emit();
  return next;
}

export async function voidInvoice(docId, reason) {
  if (!guardWrite()) return null;
  const doc = state.documents.find((item) => item.id === docId);
  const next = voidDocument(doc, reason);
  const index = state.documents.findIndex((item) => item.id === docId);
  state.documents[index] = next;
  await db.putRecord("documents", next);
  if (state.editor?.id === docId) state.editor = clone(next);
  await touch();
  emit();
  return next;
}

export async function convertQuote(quoteId, options) {
  if (!guardWrite()) return null;
  const quote = state.documents.find((item) => item.id === quoteId);
  const today = todayISO();
  const plan = conversionPlan(quote, state.documents, {
    ...options,
    today,
    issueDate: today,
    dueDate: dueDateFromTerms(today, quote.paymentTerms || state.settings.paymentTerms),
    footer: state.settings.invoiceFooter || "",
    now: new Date().toISOString(),
    number: null,
  });
  const allocated = await db.allocateNumber("invoice", state.settings.invoiceNumber, today, state.counters || defaultCounters(today));
  plan.invoice.number = allocated.number;
  state.counters = allocated.counter;
  state.documents.unshift(plan.invoice);
  quote.status = plan.quoteStatus;
  quote.updatedAt = new Date().toISOString();
  await db.putRecord("documents", plan.invoice);
  await db.putRecord("documents", quote);
  if (plan.leadId) {
    const lead = state.leads.find((item) => item.id === plan.leadId);
    if (lead) {
      lead.status = "won";
      lead.updatedAt = new Date().toISOString();
      await db.putRecord("leads", lead);
    }
  }
  await touch();
  emit();
  return plan.invoice;
}

export async function savePricebook(book) {
  if (!guardWrite()) return;
  state.pricebook = book;
  await db.setMeta("pricebook", book);
  await touch();
  emit();
}

export async function saveSettings(settings) {
  if (!guardWrite()) return;
  state.settings = { ...settings, quoteFooter: settings.quoteFooter || "", invoiceFooter: settings.invoiceFooter || "" };
  await touch();
  emit();
}

export async function saveLogo(logo) {
  if (!guardWrite()) return;
  state.logo = logo;
  await db.setMeta("logo", logo);
  await touch();
  emit();
}

export async function saveCounters(counters) {
  if (!guardWrite()) return;
  state.counters = counters;
  await db.setMeta("counters", counters);
  await touch();
  emit();
}

export function updateNextNumber(kind, seq) {
  return setNextSequence(state.counters || defaultCounters(todayISO()), state.documents, kind, seq);
}

export async function saveTemplate(template) {
  if (!guardWrite()) return null;
  const next = { ...template, id: template.id || uid(), updatedAt: new Date().toISOString(), sample: false };
  if (!String(next.title || "").trim()) throw new Error("Enter a title.");
  const index = state.templates.findIndex((item) => item.id === next.id);
  if (index >= 0) state.templates[index] = next;
  else state.templates.unshift(next);
  await db.putRecord("templates", next);
  await touch();
  emit();
  return next;
}

export async function deleteTemplate(id) {
  if (!guardWrite()) return;
  state.templates = state.templates.filter((item) => item.id !== id);
  await db.deleteRecord("templates", id);
  await touch();
  emit();
}

export async function downloadBackup() {
  if (!guardWrite()) return;
  const backup = buildBackup(state, APP_CONFIG.version);
  state.settings.lastExportAt = backup.exportedAt;
  state.settings.dataChangedAt = state.settings.dataChangedAt;
  await db.setMeta("settings", state.settings);
  refreshBanner();
  emit();
  return backup;
}

export async function commitBackup(text, mode) {
  if (!guardWrite()) return;
  const incoming = parseBackup(text);
  const next = applyImport(state, incoming, mode);
  if (next.licence?.key) {
    const checked = verifyLicenceKey(next.licence.key, publicKey());
    if (!checked.ok) next.licence = state.licence;
    else state.licence = { key: next.licence.key, ...checked.payload };
  }
  await db.replaceAll(next);
  state.settings = next.settings;
  state.pricebook = next.pricebook;
  state.leads = next.leads;
  state.documents = next.documents;
  state.templates = next.templates;
  state.opportunities = next.opportunities;
  state.counters = next.counters;
  state.logo = next.logo;
  state.pricer = freshPricer(state.pricebook);
  state.modal = null;
  refreshBanner();
  notify("Backup imported.");
  emit();
}

export async function commitV1(raw, mode) {
  if (!guardWrite()) return;
  const mapped = mapV1(raw, state.pricebook?.jobs?.length ? state.pricebook : await getSamplePricebook());
  const incoming = {
    schemaVersion: 1,
    appVersion: APP_CONFIG.version,
    exportedAt: new Date().toISOString(),
    settings: mapped.settings,
    pricebook: mapped.pricebook,
    leads: mapped.leads,
    documents: mapped.documents,
    templates: state.templates,
    opportunities: state.opportunities,
    counters: liftCounters(state.counters || defaultCounters(todayISO()), mapped.documents, todayISO()),
    logo: state.logo,
    licence: state.licence ? { key: state.licence.key } : null,
  };
  const next = applyImport(state, incoming, mode);
  await db.replaceAll(next);
  state.settings = next.settings;
  state.pricebook = next.pricebook;
  state.leads = next.leads;
  state.documents = next.documents;
  state.templates = next.templates;
  state.opportunities = next.opportunities;
  state.counters = next.counters;
  state.logo = next.logo;
  state.pricer = freshPricer(state.pricebook);
  state.showSetup = !state.settings.setupComplete;
  state.modal = null;
  notify("v1 data imported.");
  emit();
}

export function resizeImageFile(file) {
  if (!file) return Promise.reject(new Error("Choose an image."));
  if (!/^image\/(png|jpeg)$/.test(file.type)) return Promise.reject(new Error("Use a PNG or JPG logo."));
  if (file.size > 2 * 1024 * 1024) return Promise.reject(new Error("Logo must be 2 MB or smaller."));
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      const scale = Math.min(1, 600 / image.width);
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(url);
      resolve({
        dataUrl: canvas.toDataURL(file.type === "image/png" ? "image/png" : "image/jpeg", 0.9),
        width: canvas.width,
        height: canvas.height,
        updatedAt: new Date().toISOString(),
      });
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("That image could not be read."));
    };
    image.src = url;
  });
}

export function newDocument(type, lead) {
  const doc = blankDocument(type, state.settings || defaultSettings(), todayISO());
  if (lead) {
    doc.customer.name = lead.name || "";
    doc.customer.phone = lead.phone || "";
    doc.customer.email = lead.email || "";
    doc.customer.address = lead.location || "";
    doc.jobDescription = lead.jobType || "";
    doc.leadId = lead.id;
    doc.lines = [{
      id: uid(),
      description: lead.jobType || "Work",
      quantity: 1,
      unit: "job",
      unitPriceCents: Math.round(Number(lead.quoteCents) || 0),
      vatRate: state.settings?.vatRegistered ? Number(state.settings.defaultVatRate || 0) : 0,
      discountType: "none",
      discountValue: 0,
    }];
  }
  return doc;
}
