/** Gap-free document numbers. Drafts never call this. */

export function defaultCounters(isoDate) {
  const year = Number(String(isoDate || "2026-01-01").slice(0, 4)) || 2026;
  return {
    quote: { seq: 1, year },
    invoice: { seq: 1, year },
  };
}

export function formatDocNumber(format, seq, year) {
  const padding = Math.max(1, Number(format?.padding) || 4);
  const body = String(seq).padStart(padding, "0");
  const prefix = String(format?.prefix || "DOC").trim() || "DOC";
  if (format?.includeYear === false) return `${prefix}-${body}`;
  return `${prefix}-${year}-${body}`;
}

export function nextFromCounter(counter, kind, format, isoDate) {
  const year = Number(String(isoDate).slice(0, 4));
  const current = counter?.[kind] || { seq: 1, year };
  let seq = Number(current.seq) || 1;
  if (format?.resetYearly && current.year && current.year !== year) seq = 1;
  if (seq < 1) seq = 1;
  const number = formatDocNumber(format, seq, year);
  return {
    number,
    counter: {
      ...counter,
      [kind]: { seq: seq + 1, year },
    },
  };
}

export function parseDocNumber(value) {
  if (!value) return null;
  const text = String(value).trim();
  const withYear = text.match(/^(.*?)-(\d{4})-(\d+)$/);
  if (withYear) {
    return { prefix: withYear[1], year: Number(withYear[2]), seq: Number(withYear[3]) };
  }
  const plain = text.match(/^(.*?)-(\d+)$/);
  if (!plain) return null;
  return { prefix: plain[1], year: null, seq: Number(plain[2]) };
}

export function statusAssignsNumber(status) {
  return ["sent", "accepted", "converted", "issued", "part-paid", "paid", "overdue"].includes(status);
}

/**
 * Same-tab queue. Across tabs, the IndexedDB readwrite transaction is the lock:
 * the counter is read and written inside one transaction.
 */
export function createQueue() {
  let tail = Promise.resolve();
  return function run(task) {
    const job = tail.then(task, task);
    tail = job.then(() => {}, () => {});
    return job;
  };
}

export function liftCounters(counters, documents, isoDate) {
  const next = structuredClone(counters || defaultCounters(isoDate));
  for (const doc of documents || []) {
    const parsed = parseDocNumber(doc.number);
    if (!parsed) continue;
    const kind = doc.type === "invoice" ? "invoice" : "quote";
    if (!next[kind]) next[kind] = { seq: 1, year: parsed.year || next.quote.year };
    if (parsed.seq >= next[kind].seq) next[kind].seq = parsed.seq + 1;
    if (parsed.year) next[kind].year = parsed.year;
  }
  return next;
}

export function setNextSequence(counters, documents, kind, seq) {
  const value = Number(seq);
  if (!Number.isInteger(value) || value < 1) {
    throw new Error("Next number must be a whole number, 1 or more.");
  }
  const type = kind === "invoice" ? "invoice" : "quote";
  const used = (documents || []).some((doc) => doc.type === type && parseDocNumber(doc.number)?.seq === value);
  if (used) throw new Error("That number is already used. Choose a later one.");
  const next = structuredClone(counters);
  next[kind] = { ...(next[kind] || { seq: 1, year: new Date().getFullYear() }), seq: value };
  return next;
}
