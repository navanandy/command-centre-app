import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { calcDayRate, calcFlatRoof, calcGarden, calcSlates, detectKeywords, priceJob, priceLines } from "../app/js/calc.js";
import { applyImport, buildBackup, migrate, parseBackup } from "../app/js/backup.js";
import { TERMS_HINT, defaultSettings, materialiseSample } from "../app/js/defaults.js";
import { applyPayment, balanceCents, conversionPlan, effectiveStatus, outstandingCents, priceDocument } from "../app/js/docs.js";
import { base64ToBytes, signLicence, verifyLicenceKey } from "../app/js/licence.js";
import { todayISO } from "../app/js/money.js";
import { createQueue, defaultCounters, nextFromCounter, statusAssignsNumber } from "../app/js/numbering.js";
import { adjustPrices } from "../app/js/pricebook.js";
import { mapV1 } from "../app/js/v1import.js";
import { APP_CONFIG } from "../config.js";

const require = createRequire(import.meta.url);
globalThis.nacl = require("../app/vendor/nacl-fast.cjs");
const root = dirname(fileURLToPath(new URL("../package.json", import.meta.url)));
const book = JSON.parse(readFileSync(new URL("../app/data/sample-pricebook.json", import.meta.url), "utf8"));
const pack = JSON.parse(readFileSync(new URL("../app/data/sample-data.json", import.meta.url), "utf8"));
const format = { prefix: "Q", includeYear: true, padding: 4, resetYearly: false };

test("slate, flat roof, garden and day-rate calculators match the sample prices", () => {
  assert.equal(calcSlates({ count: 500, priceCents: book.calculators.slate.pricePerSlateCents, extras: [] }).totalCents, 65000);
  assert.equal(calcFlatRoof({ area: 20, rateCents: book.calculators.flat.ratePerM2Cents, extras: [] }).totalCents, 260000);
  const block = book.calculators.garden.rates.find((rate) => rate.id === "block");
  const timber = book.calculators.garden.rates.find((rate) => rate.id === "timber");
  assert.equal(calcGarden({ area: 20, rateCents: block.ratePerM2Cents, extras: [] }).totalCents, 1300000);
  assert.equal(calcGarden({ area: 20, rateCents: timber.ratePerM2Cents, extras: [] }).totalCents, 840000);
  assert.ok(book.calculators.garden.rates.some((rate) => rate.id === "steel"));
  assert.equal(calcGarden({ area: 20, rateCents: book.calculators.garden.rates.find((rate) => rate.id === "steel").ratePerM2Cents, extras: [] }).totalCents, 1080000);
  assert.equal(calcDayRate({ tradeDays: 1, labourDays: 0, crew: 1, tradeCents: 40000, labourCents: 25000 }).totalCents, 40000);
  assert.equal(calcDayRate({ tradeDays: 2, labourDays: 1, crew: 2, tradeCents: 40000, labourCents: 25000 }).totalCents, 210000);
  const withExtras = calcSlates({
    count: 500,
    priceCents: 130,
    extras: book.calculators.slate.extras.map((extra) => ({ ...extra, selected: true })),
  });
  assert.equal(withExtras.totalCents, 260000);
});

test("sample price book includes the v1 trades and the extra site trades", () => {
  const ids = new Set(book.jobs.map((job) => job.id));
  for (const id of [
    "roof-replace", "roof-slates", "roof-repair", "leadwork", "ridging", "chimney-clean", "chimney-repair", "chimney-rebuild", "skylight",
    "flat-roof-sqm", "flat-roof-torch", "flat-roof-epdm",
    "gutters-clean", "gutters-replace", "fascia-soffit", "gutters-fascia",
    "extension-single", "extension-double", "garage-conversion", "attic-conversion", "attic-dormer",
    "garden-block-sm", "garden-block-med", "garden-block-lg", "garden-block-sqm",
    "garden-timber-sm", "garden-timber-med", "garden-timber-lg", "garden-timber-sqm",
    "garden-steel-sm", "garden-steel-med", "garden-steel-lg", "garden-steel-sqm",
    "blockwork-found", "blockwork-walls", "blockwork-internal", "blockwork-garden",
    "driveway-tarmac", "driveway-block", "driveway-resin", "patio-paving", "patio-decking",
    "fencing-timber", "fencing-block", "garden-clearance", "landscaping",
    "painting-interior", "painting-room", "bathroom", "ensuite", "kitchen",
    "flooring-laminate", "flooring-tile", "plastering-full", "plastering-room", "tiling",
    "insulation-wall", "insulation-attic", "dry-lining", "stud-partition",
    "door-internal", "door-external", "windows-replace",
    "painting-exterior", "render-exterior", "power-wash", "window-clean", "handyman",
    "skip-hire", "scaffolding", "day-tradesman", "day-labourer", "day-mixed", "day-rate",
    "roof-tile-replace", "carpentry-first", "plumbing-callout", "electrical-callout",
    "groundworks", "renovation-full",
  ]) assert.ok(ids.has(id), id);
  const groups = new Set(book.jobs.map((job) => job.group));
  for (const name of ["Pitched roofing", "Flat roofing", "Plumbing", "Electrical", "Carpentry", "Groundworks", "Renovations"]) {
    assert.ok(groups.has(name), name);
  }
  const labels = book.jobs.map((job) => job.label.toLowerCase()).join(" ");
  assert.equal(labels.includes("modular"), false);
  const templateCats = new Set(pack.templates.map((item) => item.category));
  for (const name of ["facebook", "marketplace", "donedeal", "follow-up", "won", "review"]) assert.ok(templateCats.has(name), name);
});

test("add-ons, contingency percent and keyword chips", () => {
  const categories = new Set(book.addons.map((addon) => addon.category));
  for (const name of ["General", "Roofing", "Extensions", "Interior", "Outdoor", "Labour"]) assert.ok(categories.has(name));
  const contingency = book.addons.find((addon) => addon.id === "contingency");
  assert.equal(contingency.kind, "percent");
  assert.equal(contingency.percent, 10);
  const priced = priceJob({
    baseCents: 100000,
    addons: [{ ...contingency, selected: true }],
    customCents: 5000,
    siteRows: [{ amountCents: 45000 }],
  });
  assert.equal(priced.siteCents, 45000);
  assert.equal(priced.totalCents, 165000);
  const found = detectKeywords("lead flashing gone and the fascia is rotten", book.keywords);
  assert.ok(found.some((rule) => rule.addonId === "lead-flashing"));
  assert.ok(found.some((rule) => rule.material.toLowerCase().includes("fascia")));
});

test("VAT is rounded per line and broken out by rate", () => {
  const totals = priceLines([
    { quantity: 1, unitPriceCents: 10000, vatRate: 13.5, discountType: "none" },
    { quantity: 2, unitPriceCents: 333, vatRate: 23, discountType: "none" },
  ], { type: "none" });
  assert.equal(totals.lines[0].vatCents, 1350);
  assert.equal(totals.lines[1].grossCents, 666);
  assert.equal(totals.lines[1].vatCents, Math.round(666 * 23 / 100));
  assert.equal(totals.vatByRate.length, 2);
  assert.equal(totals.totalCents, totals.netCents + totals.vatCents);
  const discounted = priceLines([
    { quantity: 1, unitPriceCents: 10000, vatRate: 13.5, discountType: "percent", discountValue: 10 },
  ], { type: "percent", value: 10 });
  assert.equal(discounted.lines[0].netCents, 8100);
  assert.equal(discounted.lines[0].vatCents, Math.round(8100 * 13.5 / 100));
});

test("numbering is gap-free, drafts do not consume numbers, and rapid saves do not collide", async () => {
  let counter = defaultCounters("2026-03-01");
  const numbers = [];
  for (let index = 0; index < 5; index += 1) {
    const next = nextFromCounter(counter, "quote", format, "2026-03-01");
    numbers.push(next.number);
    counter = next.counter;
  }
  assert.deepEqual(numbers, ["Q-2026-0001", "Q-2026-0002", "Q-2026-0003", "Q-2026-0004", "Q-2026-0005"]);
  assert.equal(statusAssignsNumber("draft"), false);
  assert.equal(statusAssignsNumber("sent"), true);
  const reset = nextFromCounter(
    { quote: { seq: 8, year: 2026 }, invoice: { seq: 1, year: 2026 } },
    "quote",
    { ...format, resetYearly: true },
    "2027-01-02",
  );
  assert.equal(reset.number, "Q-2027-0001");
  const continued = nextFromCounter(
    { quote: { seq: 8, year: 2026 }, invoice: { seq: 1, year: 2026 } },
    "quote",
    format,
    "2027-01-02",
  );
  assert.equal(continued.number, "Q-2027-0008");

  const run = createQueue();
  let shared = defaultCounters("2026-01-01");
  const take = () => run(async () => {
    await new Promise((resolve) => setTimeout(resolve, 20));
    const result = nextFromCounter(shared, "quote", format, "2026-06-01");
    await new Promise((resolve) => setTimeout(resolve, 20));
    shared = result.counter;
    return result.number;
  });
  const pair = await Promise.all([take(), take()]);
  assert.equal(new Set(pair).size, 2);
  assert.deepEqual(pair.sort(), ["Q-2026-0001", "Q-2026-0002"]);
});

test("quote conversion, part payments and overdue status", () => {
  const today = "2026-06-15";
  const quote = {
    id: "q1",
    type: "quote",
    status: "sent",
    number: "Q-2026-0004",
    leadId: "lead-1",
    customer: { name: "Sample Customer A" },
    lines: [{ id: "l1", description: "Work", quantity: 1, unitPriceCents: 10000, vatRate: 13.5, discountType: "none", discountValue: 0 }],
    discount: { type: "none", value: 0 },
    paymentTerms: "14",
    depositPercent: 30,
  };
  const plan = conversionPlan(quote, [], {
    kind: "full",
    today,
    issueDate: today,
    dueDate: "2026-06-29",
    footer: "",
    now: "2026-06-15T12:00:00.000Z",
    number: "INV-2026-0003",
  });
  assert.equal(plan.invoice.number, "INV-2026-0003");
  assert.equal(plan.invoice.quoteId, "q1");
  assert.equal(plan.quoteStatus, "converted");
  assert.equal(plan.leadId, "lead-1");
  assert.equal(priceDocument(plan.invoice).totalCents, priceDocument(quote).totalCents);
  const deposit = conversionPlan(quote, [], {
    kind: "deposit",
    depositPercent: 30,
    today,
    issueDate: today,
    dueDate: today,
    now: "2026-06-15T12:00:00.000Z",
    number: "INV-2026-0004",
  });
  assert.equal(deposit.invoice.invoiceKind, "deposit");
  assert.equal(priceDocument(deposit.invoice).totalCents, Math.round(priceDocument(quote).totalCents * 0.3));

  let invoice = { ...plan.invoice, dueDate: "2026-06-20", payments: [], status: "issued", locked: true };
  invoice = applyPayment(invoice, { amountCents: 4000, date: "2026-06-16", method: "cash" }, "2026-06-16");
  assert.equal(effectiveStatus(invoice, "2026-06-16"), "part-paid");
  assert.equal(balanceCents(invoice), priceDocument(invoice).totalCents - 4000);
  assert.equal(effectiveStatus(invoice, "2026-07-01"), "overdue");
  assert.throws(() => applyPayment(invoice, { amountCents: balanceCents(invoice) + 1, date: "2026-06-16", method: "card" }, "2026-06-16"));
});

test("licence accepts a real signature and rejects tampered, wrong-product and malformed keys", () => {
  const pair = globalThis.nacl.sign.keyPair();
  const payload = { v: 1, product: "command-centre", licensee: "buyer@example.com", issued: "2026-12-09", updatesUntil: "2027-12-09", id: "abc123" };
  const key = signLicence(payload, pair.secretKey);
  assert.equal(verifyLicenceKey(key, pair.publicKey).ok, true);
  assert.equal(verifyLicenceKey(key, pair.publicKey).payload.licensee, "buyer@example.com");
  const [head, signature] = key.split(".");
  const body = head.slice(4);
  const tampered = `CC1-${body.slice(0, -2)}aa.${signature}`;
  assert.match(verifyLicenceKey(tampered, pair.publicKey).error, /not valid/);
  const other = signLicence({ ...payload, product: "other-app" }, pair.secretKey);
  assert.match(verifyLicenceKey(other, pair.publicKey).error, /different product/);
  assert.match(verifyLicenceKey("nope", pair.publicKey).error, /format/);
  assert.match(verifyLicenceKey("CC1-$$$$.$$$$", pair.publicKey).error, /format|malformed/);
  assert.equal(base64ToBytes(APP_CONFIG.publicKey).length, 32);
});

test("backup round trip and a bad file changes nothing", () => {
  const today = todayISO();
  const demo = materialiseSample(pack, book, today);
  assert.ok(demo.documents.every((doc) => doc.footer === ""));
  assert.equal(defaultSettings().quoteFooter, "");
  assert.equal(defaultSettings().invoiceFooter, "");
  assert.match(TERMS_HINT, /your responsibility/);
  const backup = buildBackup({ ...demo, licence: { key: "CC1-example.example" } }, APP_CONFIG.version);
  const text = JSON.stringify(backup);
  const parsed = parseBackup(text);
  const replaced = applyImport(demo, parsed, "replace");
  assert.equal(replaced.leads.length, demo.leads.length);
  assert.equal(replaced.documents.length, demo.documents.length);
  assert.equal(replaced.pricebook.jobs.length, demo.pricebook.jobs.length);
  assert.equal(JSON.stringify(replaced.settings), JSON.stringify(demo.settings));
  const current = { ...demo, leads: demo.leads.slice() };
  const snapshot = JSON.stringify(current.leads);
  assert.throws(() => parseBackup("{"), /Nothing was changed/);
  assert.throws(() => parseBackup(JSON.stringify({ schemaVersion: 99, settings: {}, pricebook: {}, leads: [], documents: [] })), /newer version/);
  assert.equal(JSON.stringify(current.leads), snapshot);
  const migrated = migrate({ schemaVersion: 0, settings: defaultSettings(), pricebook: book, leads: [], documents: [] });
  assert.equal(migrated.schemaVersion, 1);
  assert.ok(Array.isArray(migrated.opportunities));
});

test("v1 import maps records and drops claim wording from old footers", () => {
  const claim = ["All materials are ", "guaran", "teed for 12 months. Work is fully ", "insur", "ed."].join("");
  const mapped = mapV1({
    ecc_company: { name: "Sample Roofing", footer: claim, vat: "IE0000000S", bank: "IE00SAMPLE" },
    ecc_leads: [{ source: "direct", name: "Sample Customer A", jobtype: "Roof", location: "1 Sample Road", quote: 10, status: "new", priority: "high" }],
    ecc_rates: { "roof-repair": { label: "Roof repair / patch", small: 10, medium: 20, large: 30 } },
    ecc_docs: [{ id: 5, type: "invoice", num: "INV-2020-0009", name: "Sample Customer A", items: [{ desc: "Work", qty: 2, rate: 50 }], vatRate: 0.135, status: "paid", footer: claim, date: "2020-01-02" }],
  }, book);
  assert.equal(mapped.settings.quoteFooter, "");
  assert.equal(mapped.documents[0].footer, "");
  assert.equal(mapped.leads[0].quoteCents, 1000);
  assert.equal(mapped.pricebook.jobs.find((job) => job.id === "roof-repair").smallCents, 1000);
  assert.equal(mapped.documents[0].lines[0].vatRate, 13.5);
  assert.equal(mapped.documents[0].payments.length, 1);
  assert.equal(outstandingCents(mapped.documents, "2026-01-01"), 0);
});

test("saved document lines are independent of a later price-book change", () => {
  const line = { unitPriceCents: book.jobs[0].smallCents };
  const changed = adjustPrices(book, 10);
  assert.equal(line.unitPriceCents, book.jobs[0].smallCents);
  assert.notEqual(changed.jobs[0].smallCents, book.jobs[0].smallCents);
});

test("sample customers are fictional and the dashboard outstanding figure adds invoice balances", () => {
  const today = todayISO();
  const demo = materialiseSample(pack, book, today);
  assert.ok(demo.leads.every((lead) => lead.name.startsWith("Sample Customer")));
  assert.ok(demo.leads.every((lead) => lead.location.includes("Sampletown")));
  const expected = demo.documents.filter((doc) => doc.type === "invoice").reduce((sum, doc) => sum + balanceCents(doc), 0);
  assert.equal(outstandingCents(demo.documents, today), expected);
  assert.ok(expected > 0);
  assert.ok(demo.documents.some((doc) => effectiveStatus(doc, today) === "overdue"));
  assert.ok(demo.documents.some((doc) => effectiveStatus(doc, today) === "part-paid"));
});

test("shipped text has no personal data, secret, or old claim footer", () => {
  const banned = [
    ["EASY", " Property", " Services"].join(""),
    "sk-" + "ant-",
    ["All materials are ", "guaran", "teed"].join(""),
    "guaran" + "teed",
    "fully insur" + "ed",
  ];
  const skip = new Set(["font-data.js", "nacl-fast.min.js", "jspdf.umd.min.js", "OFL.txt", "LICENSE-jspdf.txt"]);
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      if (name === "node_modules" || name === "private" || name === ".git") continue;
      const path = join(dir, name);
      const info = statSync(path);
      if (info.isDirectory()) walk(path);
      else if (/\.(js|mjs|html|css|json|md|webmanifest|yml)$/.test(name) && !skip.has(name)) files.push(path);
    }
  };
  walk(root);
  const corpus = files.map((path) => readFileSync(path, "utf8")).join("\n");
  for (const phrase of banned) assert.equal(corpus.includes(phrase), false, phrase);
  assert.equal(/\bAn/.test("safe") || !new RegExp(`\\b${"An" + "dy"}\\b`).test(corpus), true);
  assert.equal(corpus.includes("08" + "7 "), false);
});

test("config is the source for the buy link and the manifest name matches", () => {
  const manifest = JSON.parse(readFileSync(new URL("../app/manifest.webmanifest", import.meta.url), "utf8"));
  assert.equal(manifest.name, APP_CONFIG.productName);
  assert.equal(APP_CONFIG.buyUrl, "#BUY-LINK-PLACEHOLDER");
  const sw = readFileSync(new URL("../app/sw.js", import.meta.url), "utf8");
  assert.match(sw, new RegExp(APP_CONFIG.version.replace(/\./g, "\\.")));
  const landing = readFileSync(new URL("../index.html", import.meta.url), "utf8");
  assert.match(landing, /Try the demo/);
  assert.match(landing, /responsible for the terms and claims/);
  assert.doesNotMatch(landing, /#BUY-LINK-PLACEHOLDER/);
  assert.equal(relative(root, join(root, "index.html")).startsWith("/"), false);
});
