import { calcDayRate, calcFlatRoof, calcGarden, calcSlates, detectKeywords, priceJob, sizeBand } from "./calc.js";
import { eurosToCents, uid } from "./money.js";

function centsField(raw, fallbackCents) {
  const parsed = eurosToCents(raw);
  if (!parsed.ok || parsed.empty) return fallbackCents || 0;
  return parsed.cents;
}

export function evaluatePricer(book, pricer) {
  const job = (book?.jobs || []).find((item) => item.id === pricer.jobId) || null;
  const calculators = book?.calculators || {};
  let baseCents = 0;
  let baseLabel = job?.label || "Job";
  let note = "";
  const calculator = job?.calculator || "";
  if (!job) {
    baseCents = 0;
  } else if (calculator === "slate") {
    const result = calcSlates({
      count: Number(pricer.slateCount) || 0,
      priceCents: centsField(pricer.slatePrice, calculators.slate?.pricePerSlateCents),
      extras: (calculators.slate?.extras || []).map((extra) => ({ ...extra, selected: Boolean(pricer.calcExtras?.[extra.id]) })),
    });
    baseCents = result.totalCents;
    note = `${Number(pricer.slateCount) || 0} slates`;
  } else if (calculator === "flat") {
    const result = calcFlatRoof({
      area: Number(pricer.flatSqm) || 0,
      rateCents: centsField(pricer.flatRate, calculators.flat?.ratePerM2Cents),
      extras: (calculators.flat?.extras || []).map((extra) => ({ ...extra, selected: Boolean(pricer.calcExtras?.[extra.id]) })),
    });
    baseCents = result.totalCents;
    note = `${Number(pricer.flatSqm) || 0} m²`;
  } else if (calculator === "garden") {
    const rate = (calculators.garden?.rates || []).find((item) => item.id === pricer.gardenType) || calculators.garden?.rates?.[0];
    const result = calcGarden({
      area: Number(pricer.gardenSqm) || 0,
      rateCents: rate?.ratePerM2Cents || 0,
      extras: (calculators.garden?.extras || []).map((extra) => ({ ...extra, selected: Boolean(pricer.calcExtras?.[extra.id]) })),
    });
    baseCents = result.totalCents;
    note = `${Number(pricer.gardenSqm) || 0} m² ${rate?.label || ""}`.trim();
  } else if (calculator === "day") {
    const result = calcDayRate({
      tradeDays: Number(pricer.tradeDays) || 0,
      labourDays: Number(pricer.labourDays) || 0,
      crew: Number(pricer.crew) || 0,
      tradeCents: calculators.day?.tradeCents || 0,
      labourCents: calculators.day?.labourCents || 0,
    });
    baseCents = result.totalCents;
    note = `${pricer.crew || 1} crew · ${pricer.tradeDays || 0} tradesman days · ${pricer.labourDays || 0} labourer days`;
  } else {
    const band = sizeBand(pricer.size, pricer.customSqm);
    const key = band === "small" ? "smallCents" : band === "large" ? "largeCents" : "mediumCents";
    baseCents = Math.round(Number(job[key]) || 0);
    note = pricer.size === "custom" ? `${pricer.customSqm || 0} m² uses the ${band} rate` : `${band} rate`;
  }

  const addons = (book?.addons || []).map((addon) => ({
    ...addon,
    selected: Boolean(pricer.selected?.[addon.id]),
    percent: pricer.percents?.[addon.id] ?? addon.percent,
  }));
  const custom = eurosToCents(pricer.customEuros);
  const siteRows = (pricer.siteRows || []).map((row) => ({
    ...row,
    amountCents: eurosToCents(row.euros).cents,
  })).filter((row) => row.description || row.amountCents);
  const priced = priceJob({
    baseCents,
    addons,
    customCents: custom.ok ? custom.cents : 0,
    siteRows,
  });
  const keywords = detectKeywords(pricer.notes, book?.keywords || []);
  const lines = [];
  if (job) lines.push({ id: uid(), description: `${baseLabel}${note ? ` (${note})` : ""}`, quantity: 1, unit: "job", unitPriceCents: priced.baseCents, vatRate: 0, discountType: "none", discountValue: 0 });
  for (const addon of addons) {
    if (!addon.selected || addon.kind === "percent") continue;
    lines.push({ id: uid(), description: addon.label, quantity: 1, unit: "item", unitPriceCents: addon.amountCents, vatRate: 0, discountType: "none", discountValue: 0 });
  }
  for (const row of siteRows) {
    if (!row.amountCents) continue;
    lines.push({ id: uid(), description: row.description || "Site extra", quantity: 1, unit: "item", unitPriceCents: row.amountCents, vatRate: 0, discountType: "none", discountValue: 0 });
  }
  if (custom.ok && custom.cents) {
    lines.push({ id: uid(), description: pricer.customLabel || "Custom extra", quantity: 1, unit: "item", unitPriceCents: custom.cents, vatRate: 0, discountType: "none", discountValue: 0 });
  }
  for (const percent of priced.percentLines) {
    lines.push({ id: uid(), description: `${percent.label} (${percent.percent}%)`, quantity: 1, unit: "", unitPriceCents: percent.amountCents, vatRate: 0, discountType: "none", discountValue: 0 });
  }
  return { job, priced, keywords, lines, note, baseLabel };
}
