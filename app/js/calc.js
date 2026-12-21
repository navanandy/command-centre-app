/**
 * Rounding rule: round each money line to the cent, then sum.
 * Line net = round(quantity × unit price in cents).
 * Line discounts and VAT are rounded per line. VAT is calculated
 * after line and document discounts. The grand total is the sum of
 * those already-rounded cents, not a fresh rounding of a float total.
 */
import { roundHalfUp } from "./money.js";

export function lineGrossCents(line) {
  const quantity = Number(line?.quantity);
  const price = Number(line?.unitPriceCents);
  if (!Number.isFinite(quantity) || !Number.isFinite(price)) return 0;
  return roundHalfUp(quantity * price);
}

export function priceLines(lines, discount, reverseCharge = false) {
  const prepared = (lines || []).map((line) => {
    const gross = lineGrossCents(line);
    let lineDiscount = 0;
    const type = line?.discountType || "none";
    const raw = Number(line?.discountValue) || 0;
    if (type === "percent") lineDiscount = roundHalfUp(gross * raw / 100);
    if (type === "amount") lineDiscount = roundHalfUp(raw);
    lineDiscount = Math.max(0, Math.min(gross, lineDiscount));
    return { line, gross, lineDiscount, afterLine: gross - lineDiscount, docDiscount: 0 };
  });

  const base = prepared.reduce((sum, row) => sum + row.afterLine, 0);
  if (discount?.type === "percent") {
    const percent = Number(discount.value) || 0;
    prepared.forEach((row) => {
      row.docDiscount = Math.max(0, Math.min(row.afterLine, roundHalfUp(row.afterLine * percent / 100)));
    });
  } else if (discount?.type === "amount") {
    const requested = Math.max(0, Math.min(base, roundHalfUp(Number(discount.value) || 0)));
    let left = requested;
    prepared.forEach((row, index) => {
      let share;
      if (index === prepared.length - 1) share = left;
      else if (base === 0) share = 0;
      else share = Math.min(row.afterLine, roundHalfUp(requested * row.afterLine / base));
      share = Math.max(0, Math.min(row.afterLine, share));
      row.docDiscount = share;
      left -= share;
    });
  }

  const vatMap = new Map();
  const detailed = prepared.map((row) => {
    const taxable = row.afterLine - row.docDiscount;
    const rate = reverseCharge ? 0 : Number(row.line?.vatRate);
    const safeRate = Number.isFinite(rate) ? rate : 0;
    const vat = roundHalfUp(taxable * safeRate / 100);
    vatMap.set(String(safeRate), (vatMap.get(String(safeRate)) || 0) + vat);
    return {
      id: row.line?.id,
      description: row.line?.description || "",
      quantity: Number(row.line?.quantity) || 0,
      unit: row.line?.unit || "",
      unitPriceCents: Number(row.line?.unitPriceCents) || 0,
      vatRate: safeRate,
      grossCents: row.gross,
      lineDiscountCents: row.lineDiscount,
      docDiscountCents: row.docDiscount,
      netCents: taxable,
      vatCents: vat,
      totalCents: taxable + vat,
    };
  });

  const netCents = detailed.reduce((sum, row) => sum + row.netCents, 0);
  const vatCents = detailed.reduce((sum, row) => sum + row.vatCents, 0);
  const discountCents = detailed.reduce((sum, row) => sum + row.lineDiscountCents + row.docDiscountCents, 0);
  const vatByRate = [...vatMap.entries()]
    .map(([rate, amountCents]) => ({ rate: Number(rate), amountCents }))
    .filter((row) => row.amountCents !== 0)
    .sort((a, b) => a.rate - b.rate);

  return {
    lines: detailed,
    grossCents: detailed.reduce((sum, row) => sum + row.grossCents, 0),
    discountCents,
    netCents,
    vatCents,
    totalCents: netCents + vatCents,
    vatByRate,
  };
}

export function priceDocument(doc) {
  return priceLines(doc?.lines || [], doc?.discount, Boolean(doc?.vatReverseCharge));
}

export function depositCents(totalCents, percent) {
  const share = Number(percent) || 0;
  if (share <= 0) return 0;
  return roundHalfUp((Number(totalCents) || 0) * share / 100);
}

export function calcSlates({ count, priceCents, extras }) {
  const slates = Number(count) || 0;
  const price = Number(priceCents) || 0;
  let total = roundHalfUp(slates * price);
  const picked = [];
  for (const extra of extras || []) {
    if (!extra.selected) continue;
    const amount = roundHalfUp(Number(extra.amountCents) || 0);
    total += amount;
    picked.push({ id: extra.id, label: extra.label, amountCents: amount });
  }
  return { totalCents: total, picked };
}

export function calcFlatRoof({ area, rateCents, extras }) {
  const metres = Number(area) || 0;
  const rate = Number(rateCents) || 0;
  let total = roundHalfUp(metres * rate);
  const picked = [];
  for (const extra of extras || []) {
    if (!extra.selected) continue;
    const amount = roundHalfUp(Number(extra.amountCents) || 0);
    total += amount;
    picked.push({ id: extra.id, label: extra.label, amountCents: amount });
  }
  return { totalCents: total, picked };
}

export function calcGarden({ area, rateCents, extras }) {
  return calcFlatRoof({ area, rateCents, extras });
}

export function calcDayRate({ tradeDays, labourDays, crew, tradeCents, labourCents }) {
  const trades = Number(tradeDays) || 0;
  const labour = Number(labourDays) || 0;
  const workers = Math.max(0, Number(crew) || 0);
  const total = roundHalfUp((trades * (Number(tradeCents) || 0) + labour * (Number(labourCents) || 0)) * workers);
  return { totalCents: total };
}

export function sizeBand(size, sqm) {
  if (size === "custom") {
    const area = Number(sqm) || 0;
    if (area < 30) return "small";
    if (area < 80) return "medium";
    return "large";
  }
  if (size === "small" || size === "large") return size;
  return "medium";
}

export function priceJob(input) {
  const base = roundHalfUp(Number(input.baseCents) || 0);
  let fixed = 0;
  for (const addon of input.addons || []) {
    if (!addon.selected || addon.kind === "percent") continue;
    fixed += roundHalfUp(Number(addon.amountCents) || 0);
  }
  const custom = roundHalfUp(Number(input.customCents) || 0);
  const site = (input.siteRows || []).reduce((sum, row) => sum + roundHalfUp(Number(row.amountCents) || 0), 0);
  const subtotal = base + fixed + custom + site;
  let percentAdd = 0;
  const percentLines = [];
  for (const addon of input.addons || []) {
    if (!addon.selected || addon.kind !== "percent") continue;
    const amount = roundHalfUp(subtotal * (Number(addon.percent) || 0) / 100);
    percentAdd += amount;
    percentLines.push({ id: addon.id, label: addon.label, amountCents: amount, percent: Number(addon.percent) || 0 });
  }
  return {
    baseCents: base,
    fixedCents: fixed,
    customCents: custom,
    siteCents: site,
    subtotalCents: subtotal,
    percentCents: percentAdd,
    percentLines,
    totalCents: subtotal + percentAdd,
  };
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function detectKeywords(text, keywords) {
  const haystack = String(text || "");
  const found = [];
  for (const rule of keywords || []) {
    const hit = (rule.phrases || []).some((phrase) => {
      const needle = String(phrase || "").trim();
      if (!needle) return false;
      const pattern = new RegExp(`(^|[^a-z0-9])${escapeRegExp(needle)}([^a-z0-9]|$)`, "i");
      return pattern.test(haystack);
    });
    if (hit) found.push(rule);
  }
  return found;
}

export function netForGross(grossCents, rate) {
  const gross = roundHalfUp(Number(grossCents) || 0);
  const safeRate = Number(rate) || 0;
  if (!safeRate) return gross;
  let net = roundHalfUp(gross / (1 + safeRate / 100));
  const vatOf = (value) => roundHalfUp(value * safeRate / 100);
  for (let step = 0; step < 6; step += 1) {
    const diff = gross - (net + vatOf(net));
    if (diff === 0) break;
    net += diff > 0 ? 1 : -1;
  }
  return Math.max(0, net);
}
