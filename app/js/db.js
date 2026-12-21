import { nextFromCounter } from "./numbering.js";

const DB_NAME = "command-centre";
const DB_VERSION = 1;
const STORES = ["meta", "leads", "documents", "templates", "opportunities"];

let databasePromise;

function request(req) {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export function openDb() {
  if (!databasePromise) {
    databasePromise = new Promise((resolve, reject) => {
      const opened = indexedDB.open(DB_NAME, DB_VERSION);
      opened.onupgradeneeded = () => {
        const db = opened.result;
        for (const name of STORES) {
          if (!db.objectStoreNames.contains(name)) {
            db.createObjectStore(name, { keyPath: name === "meta" ? "key" : "id" });
          }
        }
      };
      opened.onsuccess = () => resolve(opened.result);
      opened.onerror = () => reject(opened.error);
    });
  }
  return databasePromise;
}

export async function getMeta(key) {
  const db = await openDb();
  const row = await request(db.transaction("meta", "readonly").objectStore("meta").get(key));
  return row ? row.value : null;
}

export async function setMeta(key, value) {
  const db = await openDb();
  const tx = db.transaction("meta", "readwrite");
  tx.objectStore("meta").put({ key, value });
  await transactionDone(tx);
}

export async function getAll(store) {
  const db = await openDb();
  const rows = await request(db.transaction(store, "readonly").objectStore(store).getAll());
  return rows || [];
}

export async function putRecord(store, record) {
  const db = await openDb();
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).put(record);
  await transactionDone(tx);
}

export async function deleteRecord(store, id) {
  const db = await openDb();
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).delete(id);
  await transactionDone(tx);
}

export async function clearStore(store) {
  const db = await openDb();
  const tx = db.transaction(store, "readwrite");
  tx.objectStore(store).clear();
  await transactionDone(tx);
}

function transactionDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("The save was aborted."));
  });
}

/**
 * Assigns the next number inside one readwrite transaction so two tabs
 * cannot take the same number.
 */
export async function allocateNumber(kind, format, isoDate, fallback) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("meta", "readwrite");
    const store = tx.objectStore("meta");
    const getRequest = store.get("counters");
    getRequest.onsuccess = () => {
      const current = getRequest.result?.value || fallback;
      const result = nextFromCounter(current, kind, format, isoDate);
      store.put({ key: "counters", value: result.counter });
      tx.oncomplete = () => resolve(result);
    };
    getRequest.onerror = () => reject(getRequest.error);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Could not assign a number."));
  });
}

export async function replaceAll(state) {
  const db = await openDb();
  const tx = db.transaction(STORES, "readwrite");
  tx.objectStore("leads").clear();
  tx.objectStore("documents").clear();
  tx.objectStore("templates").clear();
  tx.objectStore("opportunities").clear();
  for (const lead of state.leads || []) tx.objectStore("leads").put(lead);
  for (const doc of state.documents || []) tx.objectStore("documents").put(doc);
  for (const template of state.templates || []) tx.objectStore("templates").put(template);
  for (const item of state.opportunities || []) tx.objectStore("opportunities").put(item);
  const meta = tx.objectStore("meta");
  meta.put({ key: "settings", value: state.settings });
  meta.put({ key: "pricebook", value: state.pricebook });
  meta.put({ key: "counters", value: state.counters });
  meta.put({ key: "logo", value: state.logo });
  if (state.licence?.key) meta.put({ key: "licence", value: { key: state.licence.key } });
  await transactionDone(tx);
}

export async function clearBusinessData() {
  const db = await openDb();
  const tx = db.transaction(STORES, "readwrite");
  tx.objectStore("leads").clear();
  tx.objectStore("documents").clear();
  tx.objectStore("templates").clear();
  tx.objectStore("opportunities").clear();
  const meta = tx.objectStore("meta");
  meta.delete("settings");
  meta.delete("pricebook");
  meta.delete("counters");
  meta.delete("logo");
  await transactionDone(tx);
}
