import { pricebookToCsv, csvToPricebook, adjustPrices, resetSection, moveItem, duplicateJob, renameGroup, pricebookHasSamples } from "../pricebook.js";
import { button, downloadText, field, h, readFile } from "../dom.js";
import { centsToInput, eurosToCents, formatMoney, uid } from "../money.js";
import { emit, getSamplePricebook, guardWrite, notify, savePricebook, state } from "../store.js";

export async function renderPricebook(main) {
  const book = state.pricebook;
  main.append(h("h1", { id: "page-title", tabindex: "-1" }, "Price book"));
  if (pricebookHasSamples(book) && !state.settings.pricebookReviewed) {
    main.append(h("p", { class: "banner", role: "status" }, "These are sample prices. Edit them to your own. ",
      button("I have reviewed the prices", { onClick: () => { if (!guardWrite()) return; state.settings.pricebookReviewed = true; savePricebook(book); } })));
  }
  main.append(h("p", { class: "hint" }, "Changing prices does not change quotes and invoices you have already saved. A percentage change rounds prices of €20 or more to the nearest €5, and smaller rates to the nearest 5 cents."));
  let percent = "10";
  main.append(h("div", { class: "button-row" },
    field("bulk-percent", "Percent change", h("input", { id: "bulk-percent", inputmode: "decimal", value: "10", onInput: (event) => { percent = event.target.value; } })),
    button("Increase", { onClick: () => applyBulk(Number(percent || 10)) }),
    button("Decrease", { onClick: () => applyBulk(-Number(percent || 10)) }),
    button("Export CSV", { onClick: () => { if (!guardWrite()) return; downloadText("price-book.csv", pricebookToCsv(book), "text/csv"); } }),
    h("label", { class: "file-button" }, "Import CSV", h("input", { type: "file", accept: ".csv,text/csv", onChange: (event) => importCsv(event.target.files?.[0]) })),
  ));
  const groups = [];
  for (const job of book.jobs || []) if (job.group && !groups.includes(job.group)) groups.push(job.group);
  for (const group of groups) {
    const jobs = book.jobs.map((job, index) => ({ job, index })).filter((item) => item.job.group === group);
    main.append(h("details", { class: "card", open: group === groups[0] ? "true" : null },
      h("summary", null, group),
      h("div", { class: "button-row" }, button("Rename group", { onClick: () => { const name = prompt("Group name", group); if (!name || state.demo) { if (state.demo) guardWrite(); return; } savePricebook(renameGroup(book, group, name)).catch((error) => notify(error.message)); } })),
      ...jobs.map(({ job, index }) => jobRow(book, job, index)),
    ));
  }
  main.append(h("form", { class: "card", onSubmit: (event) => { event.preventDefault(); addJob(new FormData(event.target)); event.target.reset(); } },
    h("h2", null, "Add a job"),
    field("new-job-label", "Label", h("input", { id: "new-job-label", name: "label", required: "true" })),
    field("new-job-group", "Group", h("input", { id: "new-job-group", name: "group", required: "true" })),
    field("new-job-small", "Small (euro)", h("input", { id: "new-job-small", name: "small", inputmode: "decimal" })),
    field("new-job-medium", "Medium (euro)", h("input", { id: "new-job-medium", name: "medium", inputmode: "decimal" })),
    field("new-job-large", "Large (euro)", h("input", { id: "new-job-large", name: "large", inputmode: "decimal" })),
    h("button", { class: "primary", type: "submit" }, "Add job"),
  ));
  main.append(calculatorSection(book));
  main.append(addonSection(book));
  main.append(keywordSection(book));
  main.append(h("div", { class: "button-row" },
    resetButton("Reset jobs to sample", "jobs"),
    resetButton("Reset calculators to sample", "calculators"),
    resetButton("Reset add-ons to sample", "addons"),
    resetButton("Reset keywords to sample", "keywords"),
  ));
}

function jobRow(book, job, index) {
  const money = (cents, set) => h("input", {
    "aria-label": `${job.label} price`,
    inputmode: "decimal",
    value: cents == null ? "" : centsToInput(cents),
    disabled: state.demo,
    onChange: (event) => { const parsed = eurosToCents(event.target.value); if (!parsed.ok) { notify(parsed.error); return; } set(parsed.cents); job.sample = false; savePricebook(book); },
  });
  return h("div", { class: "job-row" },
    h("input", { "aria-label": "Job name", value: job.label, disabled: state.demo, onChange: (event) => { job.label = event.target.value; job.sample = false; savePricebook(book); } }),
    job.sample ? h("span", { class: "badge" }, "Sample") : null,
    job.smallCents == null ? h("span", { class: "muted" }, "Calculator") : h("span", { class: "price-fields" }, money(job.smallCents, (value) => { job.smallCents = value; }), money(job.mediumCents, (value) => { job.mediumCents = value; }), money(job.largeCents, (value) => { job.largeCents = value; })),
    button("Up", { onClick: () => savePricebook({ ...book, jobs: moveItem(book.jobs, index, -1) }) }),
    button("Down", { onClick: () => savePricebook({ ...book, jobs: moveItem(book.jobs, index, 1) }) }),
    button("Duplicate", { onClick: () => { const jobs = book.jobs.slice(); jobs.splice(index + 1, 0, duplicateJob(job)); savePricebook({ ...book, jobs }); } }),
    button("Delete", { class: "danger", onClick: () => { if (!guardWrite()) return; book.jobs.splice(index, 1); savePricebook(book); } }),
  );
}

function addJob(data) {
  if (!guardWrite()) return;
  const book = state.pricebook;
  book.jobs.push({
    id: uid(),
    group: data.get("group"),
    label: data.get("label"),
    smallCents: eurosToCents(data.get("small")).cents,
    mediumCents: eurosToCents(data.get("medium")).cents,
    largeCents: eurosToCents(data.get("large")).cents,
    unitNote: "",
    calculator: null,
    sample: false,
    updatedAt: new Date().toISOString(),
  });
  savePricebook(book);
}

function applyBulk(percent) {
  if (!guardWrite()) return;
  if (!Number.isFinite(percent) || percent === 0) { notify("Enter a percent other than zero."); return; }
  savePricebook(adjustPrices(state.pricebook, percent)).catch((error) => notify(error.message));
}

async function importCsv(file) {
  if (!file || !guardWrite()) return;
  try {
    const book = csvToPricebook(await readFile(file));
    await savePricebook(book);
    notify("Price book imported.");
  } catch (error) {
    notify(error.message);
  }
}

function calculatorSection(book) {
  const calc = book.calculators;
  const rate = (label, value, set) => field(label, label, h("input", {
    id: label, inputmode: "decimal", value: centsToInput(value), disabled: state.demo,
    onChange: (event) => { const parsed = eurosToCents(event.target.value); if (!parsed.ok) return notify(parsed.error); set(parsed.cents); savePricebook(book); },
  }));
  return h("section", { class: "card" },
    h("h2", null, "Calculators"),
    rate("Slate price", calc.slate.pricePerSlateCents, (value) => { calc.slate.pricePerSlateCents = value; calc.slate.sample = false; }),
    ...(calc.slate.extras || []).map((extra) => rate(extra.label, extra.amountCents, (value) => { extra.amountCents = value; extra.sample = false; })),
    rate("Flat roof per m²", calc.flat.ratePerM2Cents, (value) => { calc.flat.ratePerM2Cents = value; calc.flat.sample = false; }),
    ...(calc.flat.extras || []).map((extra) => rate(extra.label, extra.amountCents, (value) => { extra.amountCents = value; extra.sample = false; })),
    ...(calc.garden.rates || []).map((item) => rate(`${item.label} per m²`, item.ratePerM2Cents, (value) => { item.ratePerM2Cents = value; item.sample = false; calc.garden.sample = false; })),
    ...(calc.garden.extras || []).map((extra) => rate(extra.label, extra.amountCents, (value) => { extra.amountCents = value; extra.sample = false; })),
    rate("Tradesman day", calc.day.tradeCents, (value) => { calc.day.tradeCents = value; calc.day.sample = false; }),
    rate("Labourer day", calc.day.labourCents, (value) => { calc.day.labourCents = value; calc.day.sample = false; }),
  );
}

function addonSection(book) {
  return h("section", { class: "card" },
    h("h2", null, "Add-on library"),
    ...(book.addons || []).map((addon, index) => h("div", { class: "job-row" },
      h("span", { class: "muted" }, addon.category),
      h("input", { "aria-label": "Add-on name", value: addon.label, disabled: state.demo, onChange: (event) => { addon.label = event.target.value; addon.sample = false; savePricebook(book); } }),
      addon.kind === "percent"
        ? h("input", { "aria-label": "Percent", inputmode: "decimal", value: addon.percent, disabled: state.demo, onChange: (event) => { addon.percent = Number(event.target.value) || 0; addon.sample = false; savePricebook(book); } })
        : h("input", { "aria-label": "Amount in euro", inputmode: "decimal", value: centsToInput(addon.amountCents), disabled: state.demo, onChange: (event) => { const parsed = eurosToCents(event.target.value); addon.amountCents = parsed.cents; addon.sample = false; savePricebook(book); } }),
      addon.sample ? h("span", { class: "badge" }, "Sample") : null,
      button("Delete", { class: "danger", onClick: () => { if (!guardWrite()) return; book.addons.splice(index, 1); savePricebook(book); } }),
    )),
    button("Add extra", { onClick: () => { if (!guardWrite()) return; book.addons.push({ id: uid(), category: "General", label: "New extra", kind: "fixed", amountCents: 0, percent: 0, defaultOn: false, sample: false }); savePricebook(book); } }),
  );
}

function keywordSection(book) {
  return h("section", { class: "card" },
    h("h2", null, "Keyword map"),
    ...(book.keywords || []).map((rule, index) => h("div", { class: "job-row" },
      h("input", { "aria-label": "Phrases, separated by commas", value: (rule.phrases || []).join(", "), disabled: state.demo, onChange: (event) => { rule.phrases = event.target.value.split(",").map((item) => item.trim()).filter(Boolean); rule.sample = false; savePricebook(book); } }),
      h("input", { "aria-label": "Material note", value: rule.material || "", disabled: state.demo, onChange: (event) => { rule.material = event.target.value; rule.sample = false; savePricebook(book); } }),
      h("select", { "aria-label": "Matching extra", disabled: state.demo, value: rule.addonId, onChange: (event) => { rule.addonId = event.target.value; rule.sample = false; savePricebook(book); } },
        h("option", { value: "" }, "No extra"),
        (book.addons || []).map((addon) => h("option", { value: addon.id, selected: addon.id === rule.addonId }, addon.label))),
      button("Delete", { class: "danger", onClick: () => { if (!guardWrite()) return; book.keywords.splice(index, 1); savePricebook(book); } }),
    )),
    button("Add keyword", { onClick: () => { if (!guardWrite()) return; book.keywords.push({ id: uid(), phrases: ["word"], addonId: "", material: "", sample: false }); savePricebook(book); } }),
  );
}

function resetButton(label, section) {
  return button(label, { onClick: async () => {
    if (!guardWrite()) return;
    if (!confirm(`Replace the current ${section} with the sample set?`)) return;
    const sample = await getSamplePricebook();
    const next = resetSection(state.pricebook, section, sample);
    state.settings.pricebookReviewed = false;
    await savePricebook(next);
  } });
}

void emit;
