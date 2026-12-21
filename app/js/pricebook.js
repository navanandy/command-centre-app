import { roundHalfUp } from "./money.js";
import { uid } from "./money.js";

export function emptyPricebook() {
  return {
    jobs: [],
    calculators: {
      slate: { pricePerSlateCents: 0, sample: false, extras: [] },
      flat: { ratePerM2Cents: 0, sample: false, extras: [] },
      garden: { sample: false, rates: [
        { id: "block", label: "Block", ratePerM2Cents: 0, sample: false },
        { id: "timber", label: "Timber frame", ratePerM2Cents: 0, sample: false },
        { id: "steel", label: "Steel frame", ratePerM2Cents: 0, sample: false },
      ], extras: [] },
      day: { tradeCents: 0, labourCents: 0, sample: false },
    },
    addons: [],
    keywords: [],
  };
}

export function pricebookHasSamples(book) {
  if (!book) return false;
  if ((book.jobs || []).some((job) => job.sample)) return true;
  if ((book.addons || []).some((addon) => addon.sample)) return true;
  if ((book.keywords || []).some((rule) => rule.sample)) return true;
  const calculators = book.calculators || {};
  if (calculators.slate?.sample || calculators.flat?.sample || calculators.garden?.sample || calculators.day?.sample) return true;
  return false;
}

function roundAdjusted(cents, factor) {
  const next = (Number(cents) || 0) * factor;
  if (Math.abs(next) < 2000) return roundHalfUp(next / 5) * 5;
  return roundHalfUp(next / 500) * 500;
}

export function adjustPrices(book, percent) {
  const factor = 1 + (Number(percent) || 0) / 100;
  const next = structuredClone(book);
  const stamp = new Date().toISOString();
  next.jobs = (next.jobs || []).map((job) => {
    if (job.calculator && job.smallCents == null) return job;
    return {
      ...job,
      smallCents: job.smallCents == null ? null : roundAdjusted(job.smallCents, factor),
      mediumCents: job.mediumCents == null ? null : roundAdjusted(job.mediumCents, factor),
      largeCents: job.largeCents == null ? null : roundAdjusted(job.largeCents, factor),
      sample: false,
      updatedAt: stamp,
    };
  });
  const tweakExtra = (extra) => ({ ...extra, amountCents: roundAdjusted(extra.amountCents, factor), sample: false });
  if (next.calculators?.slate) {
    next.calculators.slate.pricePerSlateCents = roundAdjusted(next.calculators.slate.pricePerSlateCents, factor);
    next.calculators.slate.sample = false;
    next.calculators.slate.extras = (next.calculators.slate.extras || []).map(tweakExtra);
  }
  if (next.calculators?.flat) {
    next.calculators.flat.ratePerM2Cents = roundAdjusted(next.calculators.flat.ratePerM2Cents, factor);
    next.calculators.flat.sample = false;
    next.calculators.flat.extras = (next.calculators.flat.extras || []).map(tweakExtra);
  }
  if (next.calculators?.garden) {
    next.calculators.garden.sample = false;
    next.calculators.garden.rates = (next.calculators.garden.rates || []).map((rate) => ({
      ...rate,
      ratePerM2Cents: roundAdjusted(rate.ratePerM2Cents, factor),
      sample: false,
    }));
    next.calculators.garden.extras = (next.calculators.garden.extras || []).map(tweakExtra);
  }
  if (next.calculators?.day) {
    next.calculators.day.tradeCents = roundAdjusted(next.calculators.day.tradeCents, factor);
    next.calculators.day.labourCents = roundAdjusted(next.calculators.day.labourCents, factor);
    next.calculators.day.sample = false;
  }
  next.addons = (next.addons || []).map((addon) => (
    addon.kind === "percent" ? addon : { ...addon, amountCents: roundAdjusted(addon.amountCents, factor), sample: false, updatedAt: stamp }
  ));
  return next;
}

export function resetSection(book, section, sample) {
  const next = structuredClone(book);
  if (section === "jobs") next.jobs = structuredClone(sample.jobs);
  else if (section === "addons") next.addons = structuredClone(sample.addons);
  else if (section === "keywords") next.keywords = structuredClone(sample.keywords);
  else if (section === "calculators") next.calculators = structuredClone(sample.calculators);
  else throw new Error("Unknown price book section.");
  return next;
}

export function moveItem(list, index, direction) {
  const target = index + direction;
  if (target < 0 || target >= list.length) return list.slice();
  const next = list.slice();
  const [item] = next.splice(index, 1);
  next.splice(target, 0, item);
  return next;
}

export function duplicateJob(job) {
  return {
    ...structuredClone(job),
    id: uid(),
    label: `${job.label} copy`,
    sample: false,
    updatedAt: new Date().toISOString(),
  };
}

function csvCell(value) {
  const text = value == null ? "" : String(value);
  if (/[",\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`;
  return text;
}

export function pricebookToCsv(book) {
  const rows = [["section", "id", "group", "label", "small_eur", "medium_eur", "large_eur", "unit_note", "kind", "amount_eur", "percent", "category", "phrases", "addon_id", "material"]];
  for (const job of book.jobs || []) {
    rows.push(["job", job.id, job.group, job.label, money(job.smallCents), money(job.mediumCents), money(job.largeCents), job.unitNote || "", job.calculator || "", "", "", "", "", "", ""]);
  }
  for (const addon of book.addons || []) {
    rows.push(["addon", addon.id, "", addon.label, "", "", "", "", addon.kind, addon.kind === "fixed" ? money(addon.amountCents) : "", addon.kind === "percent" ? addon.percent : "", addon.category, "", "", ""]);
  }
  const calculators = book.calculators || {};
  rows.push(["calculator", "slate", "", "Price per slate", "", "", "", "", "rate", money(calculators.slate?.pricePerSlateCents), "", "", "", "", ""]);
  for (const extra of calculators.slate?.extras || []) rows.push(["calculator-extra", extra.id, "slate", extra.label, "", "", "", "", "fixed", money(extra.amountCents), "", "", "", "", ""]);
  rows.push(["calculator", "flat", "", "Rate per m2", "", "", "", "", "rate", money(calculators.flat?.ratePerM2Cents), "", "", "", "", ""]);
  for (const extra of calculators.flat?.extras || []) rows.push(["calculator-extra", extra.id, "flat", extra.label, "", "", "", "", "fixed", money(extra.amountCents), "", "", "", "", ""]);
  for (const rate of calculators.garden?.rates || []) rows.push(["calculator", `garden-${rate.id}`, "garden", rate.label, "", "", "", "", "rate", money(rate.ratePerM2Cents), "", "", "", "", ""]);
  for (const extra of calculators.garden?.extras || []) rows.push(["calculator-extra", extra.id, "garden", extra.label, "", "", "", "", "fixed", money(extra.amountCents), "", "", "", "", ""]);
  rows.push(["calculator", "day-trade", "day", "Tradesman day", "", "", "", "", "rate", money(calculators.day?.tradeCents), "", "", "", "", ""]);
  rows.push(["calculator", "day-labour", "day", "Labourer day", "", "", "", "", "rate", money(calculators.day?.labourCents), "", "", "", "", ""]);
  for (const rule of book.keywords || []) {
    rows.push(["keyword", rule.id, "", "", "", "", "", "", "", "", "", "", (rule.phrases || []).join("|"), rule.addonId || "", rule.material || ""]);
  }
  return rows.map((row) => row.map(csvCell).join(",")).join("\n");
}

function money(cents) {
  if (cents == null || cents === "") return "";
  return (Number(cents) / 100).toFixed(2);
}

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  const input = String(text || "").replace(/^\uFEFF/, "");
  for (let index = 0; index < input.length; index += 1) {
    const char = input[index];
    if (quoted) {
      if (char === '"') {
        if (input[index + 1] === '"') { cell += '"'; index += 1; }
        else quoted = false;
      } else cell += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") { row.push(cell); cell = ""; }
    else if (char === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; }
    else if (char !== "\r") cell += char;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((item) => item.some((value) => String(value).trim() !== ""));
}

function euros(value) {
  if (value == null || String(value).trim() === "") return null;
  const number = Number(String(value).replace(",", "."));
  if (!Number.isFinite(number)) throw new Error("A price in the CSV is not a number.");
  return Math.round(number * 100);
}

export function csvToPricebook(text) {
  const rows = parseCsv(text);
  if (!rows.length || rows[0][0] !== "section") throw new Error("The CSV needs the price book header row.");
  const book = emptyPricebook();
  book.calculators.garden.rates = [];
  const stamp = new Date().toISOString();
  for (const row of rows.slice(1)) {
    const section = row[0];
    if (section === "job") {
      book.jobs.push({
        id: row[1] || uid(),
        group: row[2] || "General",
        label: row[3] || "Job",
        smallCents: euros(row[4]),
        mediumCents: euros(row[5]),
        largeCents: euros(row[6]),
        unitNote: row[7] || "",
        calculator: row[8] || null,
        sample: false,
        updatedAt: stamp,
      });
    } else if (section === "addon") {
      const kind = row[8] === "percent" ? "percent" : "fixed";
      book.addons.push({
        id: row[1] || uid(),
        category: row[11] || "General",
        label: row[3] || "Extra",
        kind,
        amountCents: kind === "fixed" ? (euros(row[9]) || 0) : 0,
        percent: kind === "percent" ? Number(row[10]) || 0 : 0,
        defaultOn: false,
        sample: false,
        updatedAt: stamp,
      });
    } else if (section === "calculator") {
      const id = row[1];
      const amount = euros(row[9]) || 0;
      if (id === "slate") { book.calculators.slate.pricePerSlateCents = amount; book.calculators.slate.sample = false; }
      else if (id === "flat") { book.calculators.flat.ratePerM2Cents = amount; book.calculators.flat.sample = false; }
      else if (id === "day-trade") { book.calculators.day.tradeCents = amount; book.calculators.day.sample = false; }
      else if (id === "day-labour") { book.calculators.day.labourCents = amount; book.calculators.day.sample = false; }
      else if (String(id).startsWith("garden-")) {
        book.calculators.garden.sample = false;
        book.calculators.garden.rates.push({ id: String(id).replace("garden-", ""), label: row[3] || id, ratePerM2Cents: amount, sample: false });
      }
    } else if (section === "calculator-extra") {
      const group = row[2];
      const extra = { id: row[1] || uid(), label: row[3] || "Extra", amountCents: euros(row[9]) || 0, sample: false };
      if (group === "slate") book.calculators.slate.extras.push(extra);
      else if (group === "flat") book.calculators.flat.extras.push(extra);
      else book.calculators.garden.extras.push(extra);
    } else if (section === "keyword") {
      book.keywords.push({
        id: row[1] || uid(),
        phrases: String(row[12] || "").split("|").map((item) => item.trim()).filter(Boolean),
        addonId: row[13] || "",
        material: row[14] || "",
        sample: false,
        updatedAt: stamp,
      });
    } else {
      throw new Error("The CSV has a row this app does not understand.");
    }
  }
  return book;
}

export function renameGroup(book, from, to) {
  const next = structuredClone(book);
  const label = String(to || "").trim();
  if (!label) throw new Error("Enter a group name.");
  next.jobs = next.jobs.map((job) => (job.group === from ? { ...job, group: label, sample: false } : job));
  return next;
}
