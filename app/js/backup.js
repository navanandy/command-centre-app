import { SCHEMA_VERSION } from "./defaults.js";
import { liftCounters } from "./numbering.js";
import { priceDocument } from "./docs.js";

export { SCHEMA_VERSION };

const migrations = {
  0(data) {
    data.opportunities = data.opportunities || [];
    data.templates = data.templates || [];
    data.schemaVersion = 1;
    return data;
  },
};

export function migrate(data) {
  let version = Number(data.schemaVersion ?? 0);
  if (version > SCHEMA_VERSION) {
    throw new Error("This backup was made by a newer version of the app. Nothing was changed.");
  }
  const next = structuredClone(data);
  while (version < SCHEMA_VERSION) {
    const step = migrations[version];
    if (!step) throw new Error("This backup cannot be migrated. Nothing was changed.");
    step(next);
    version = Number(next.schemaVersion);
  }
  next.schemaVersion = SCHEMA_VERSION;
  return next;
}

export function buildBackup(state, appVersion) {
  return {
    schemaVersion: SCHEMA_VERSION,
    appVersion,
    exportedAt: new Date().toISOString(),
    settings: state.settings,
    pricebook: state.pricebook,
    leads: state.leads,
    documents: state.documents,
    templates: state.templates,
    opportunities: state.opportunities,
    counters: state.counters,
    logo: state.logo,
    licence: state.licence ? { key: state.licence.key } : null,
  };
}

export function parseBackup(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("That file is not valid JSON. Nothing was changed.");
  }
  if (!data || typeof data !== "object" || Array.isArray(data)) {
    throw new Error("That file has the wrong structure. Nothing was changed.");
  }
  if (typeof data.schemaVersion !== "number") {
    throw new Error("That file has no schema version. Nothing was changed.");
  }
  if (!data.settings || !data.pricebook || !Array.isArray(data.leads) || !Array.isArray(data.documents)) {
    throw new Error("That file is missing data this app expects. Nothing was changed.");
  }
  return migrate(data);
}

function newer(a, b) {
  return String(a || "") >= String(b || "");
}

function mergeById(localItems, incomingItems, localStamp, incomingStamp) {
  const map = new Map();
  for (const item of localItems || []) map.set(item.id, item);
  for (const item of incomingItems || []) {
    const existing = map.get(item.id);
    if (!existing) {
      map.set(item.id, item);
      continue;
    }
    const existingTime = existing.updatedAt || localStamp || "";
    const incomingTime = item.updatedAt || incomingStamp || "";
    if (newer(incomingTime, existingTime)) map.set(item.id, item);
  }
  return [...map.values()];
}

export function applyImport(current, incoming, mode) {
  if (mode === "replace") {
    const documents = incoming.documents || [];
    return {
      settings: structuredClone(incoming.settings),
      pricebook: structuredClone(incoming.pricebook),
      leads: structuredClone(incoming.leads || []),
      documents: structuredClone(documents),
      templates: structuredClone(incoming.templates || []),
      opportunities: structuredClone(incoming.opportunities || []),
      counters: liftCounters(incoming.counters, documents, incoming.exportedAt || new Date().toISOString()),
      logo: incoming.logo ? structuredClone(incoming.logo) : null,
      licence: incoming.licence?.key ? structuredClone(incoming.licence) : current.licence,
    };
  }
  if (mode !== "merge") throw new Error("Choose replace or merge.");
  const documents = mergeById(current.documents, incoming.documents, current.settings?.dataChangedAt, incoming.exportedAt);
  const settings = newer(incoming.settings?.dataChangedAt, current.settings?.dataChangedAt)
    ? structuredClone(incoming.settings)
    : structuredClone(current.settings);
  const useIncomingBook = newer(incoming.exportedAt, current.settings?.dataChangedAt);
  return {
    settings,
    pricebook: useIncomingBook ? structuredClone(incoming.pricebook) : structuredClone(current.pricebook),
    leads: mergeById(current.leads, incoming.leads, current.settings?.dataChangedAt, incoming.exportedAt),
    documents,
    templates: mergeById(current.templates, incoming.templates, current.settings?.dataChangedAt, incoming.exportedAt),
    opportunities: mergeById(current.opportunities, incoming.opportunities, current.settings?.dataChangedAt, incoming.exportedAt),
    counters: liftCounters(
      {
        quote: { seq: Math.max(current.counters?.quote?.seq || 1, incoming.counters?.quote?.seq || 1), year: incoming.counters?.quote?.year || current.counters?.quote?.year },
        invoice: { seq: Math.max(current.counters?.invoice?.seq || 1, incoming.counters?.invoice?.seq || 1), year: incoming.counters?.invoice?.year || current.counters?.invoice?.year },
      },
      documents,
      incoming.exportedAt,
    ),
    logo: newer(incoming.exportedAt, current.logo?.updatedAt) && incoming.logo ? structuredClone(incoming.logo) : current.logo,
    licence: current.licence?.key ? current.licence : (incoming.licence?.key ? structuredClone(incoming.licence) : null),
  };
}

export function backupSummary(data) {
  return {
    leads: (data.leads || []).length,
    documents: (data.documents || []).length,
    templates: (data.templates || []).length,
    jobs: (data.pricebook?.jobs || []).length,
    logo: Boolean(data.logo?.dataUrl),
    business: data.settings?.businessName || "No business name",
    exportedAt: data.exportedAt || "",
  };
}

function csvCell(value) {
  const text = value == null ? "" : String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

function csv(rows) {
  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

export function leadsToCsv(leads) {
  const rows = [["name", "phone", "email", "source", "status", "priority", "job", "location", "quote_eur", "follow_up", "notes", "created"]];
  for (const lead of leads || []) {
    rows.push([
      lead.name, lead.phone, lead.email, lead.source, lead.status, lead.priority, lead.jobType, lead.location,
      ((lead.quoteCents || 0) / 100).toFixed(2), lead.followUpDate || "", lead.notes || "", lead.createdAt || "",
    ]);
  }
  return csv(rows);
}

export function documentsToCsv(documents) {
  const rows = [["type", "number", "status", "customer", "issue_date", "due_date", "total_eur", "paid_eur", "balance_eur", "quote_id"]];
  for (const doc of documents || []) {
    const totals = priceDocument(doc);
    const paid = (doc.payments || []).reduce((sum, payment) => sum + (payment.amountCents || 0), 0);
    rows.push([
      doc.type, doc.number || "", doc.status, doc.customer?.name || "", doc.issueDate || "", doc.dueDate || "",
      (totals.totalCents / 100).toFixed(2), (paid / 100).toFixed(2), (Math.max(0, totals.totalCents - paid) / 100).toFixed(2), doc.quoteId || "",
    ]);
  }
  return csv(rows);
}

export function paymentsToCsv(documents) {
  const rows = [["invoice", "date", "amount_eur", "method", "customer"]];
  for (const doc of documents || []) {
    for (const payment of doc.payments || []) {
      rows.push([doc.number || doc.id, payment.date, (payment.amountCents / 100).toFixed(2), payment.method, doc.customer?.name || ""]);
    }
  }
  return csv(rows);
}
