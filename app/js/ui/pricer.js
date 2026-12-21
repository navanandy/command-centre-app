import { eurosToCents, formatMoney, uid } from "../money.js";
import { evaluatePricer } from "../pricer-model.js";
import { beginDocument, emit, navigate, newDocument, state } from "../store.js";
import { button, field, h } from "../dom.js";

export function renderPricer(main) {
  const book = state.pricebook;
  const pricer = state.pricer;
  const result = evaluatePricer(book, pricer);
  const moneyOpts = { symbol: state.settings?.currencySymbol, currency: state.settings?.currency };
  main.append(h("h1", { id: "page-title", tabindex: "-1" }, "Pricer"));
  if ((book.jobs || []).some((job) => job.sample) && !state.settings?.pricebookReviewed) {
    main.append(h("p", { class: "banner", role: "status" }, "These are sample prices. Edit them to your own."));
  }
  const groups = [];
  for (const job of book.jobs || []) if (!groups.includes(job.group)) groups.push(job.group);
  main.append(field("pricer-job", "Job type", h("select", {
    id: "pricer-job",
    value: pricer.jobId,
    onChange: (event) => { pricer.jobId = event.target.value; emit(); },
  }, h("option", { value: "" }, "Select a job"), groups.map((group) => h("optgroup", { label: group },
    book.jobs.filter((job) => job.group === group).map((job) => h("option", { value: job.id, selected: job.id === pricer.jobId }, job.label)))))));

  if (result.job?.calculator === "slate") main.append(calcBox("Slate calculator", [
    num("slate-count", "Number of slates", pricer.slateCount, (value) => { pricer.slateCount = value; }),
    num("slate-price", "Price per slate (euro)", pricer.slatePrice, (value) => { pricer.slatePrice = value; }),
  ], (book.calculators?.slate?.extras || []), result.priced.baseCents));
  if (result.job?.calculator === "flat") main.append(calcBox("Flat roof calculator", [
    num("flat-sqm", "Area (m²)", pricer.flatSqm, (value) => { pricer.flatSqm = value; }),
    num("flat-rate", "Rate per m² (euro)", pricer.flatRate, (value) => { pricer.flatRate = value; }),
  ], book.calculators?.flat?.extras || [], result.priced.baseCents));
  if (result.job?.calculator === "garden") main.append(calcBox("Garden building calculator", [
    num("garden-sqm", "Area (m²)", pricer.gardenSqm, (value) => { pricer.gardenSqm = value; }),
    field("garden-type", "Construction", h("select", {
      id: "garden-type",
      value: pricer.gardenType,
      onChange: (event) => { pricer.gardenType = event.target.value; emit(); },
    }, (book.calculators?.garden?.rates || []).map((rate) => h("option", { value: rate.id, selected: rate.id === pricer.gardenType }, `${rate.label} (${formatMoney(rate.ratePerM2Cents, moneyOpts)} / m²)`)))),
  ], book.calculators?.garden?.extras || [], result.priced.baseCents));
  if (result.job?.calculator === "day") main.append(calcBox("Day rate calculator", [
    num("trade-days", "Tradesman days", pricer.tradeDays, (value) => { pricer.tradeDays = value; }),
    num("labour-days", "Labourer days", pricer.labourDays, (value) => { pricer.labourDays = value; }),
    num("crew", "Number of crew", pricer.crew, (value) => { pricer.crew = value; }),
  ], [], result.priced.baseCents));
  if (result.job && !result.job.calculator) {
    main.append(field("pricer-size", "Size", h("select", {
      id: "pricer-size",
      value: pricer.size,
      onChange: (event) => { pricer.size = event.target.value; emit(); },
    }, [["small", "Small"], ["medium", "Medium"], ["large", "Large"], ["custom", "Custom area"]].map(([value, label]) => h("option", { value, selected: pricer.size === value }, label)))));
    if (pricer.size === "custom") main.append(num("custom-sqm", "Floor area (m²)", pricer.customSqm, (value) => { pricer.customSqm = value; }));
    main.append(h("p", { class: "hint" }, result.note));
  }

  const categories = [];
  for (const addon of book.addons || []) if (!categories.includes(addon.category)) categories.push(addon.category);
  main.append(h("section", { class: "card" },
    h("h2", null, "Add-ons and extras"),
    ...categories.map((category) => h("fieldset", { class: "checks" },
      h("legend", null, category),
      ...book.addons.filter((addon) => addon.category === category).map((addon) => h("label", { class: "check" },
        h("input", {
          type: "checkbox",
          checked: Boolean(pricer.selected?.[addon.id]),
          onChange: (event) => { pricer.selected[addon.id] = event.target.checked; emit(); },
        }),
        h("span", null, addon.kind === "percent"
          ? `${addon.label}`
          : `${addon.label} (${formatMoney(addon.amountCents, moneyOpts)})`),
        addon.sample ? h("span", { class: "badge" }, "Sample") : null,
        addon.kind === "percent" ? h("input", {
          class: "percent-input",
          id: `percent-${addon.id}`,
          inputmode: "decimal",
          "aria-label": `${addon.label} percent`,
          value: pricer.percents?.[addon.id] ?? addon.percent,
          onInput: (event) => { pricer.percents[addon.id] = Number(event.target.value) || 0; emit(); },
        }) : null,
      )),
    )),
    h("div", { class: "grid-2" },
      num("custom-extra", "Custom extra (euro)", pricer.customEuros, (value) => { pricer.customEuros = value; }),
      field("custom-label", "Custom label", h("input", { id: "custom-label", value: pricer.customLabel, placeholder: "For example, permit fee", onInput: (event) => { pricer.customLabel = event.target.value; } })),
    ),
  ));

  main.append(field("pricer-notes", "Paste job description / lead here", h("textarea", {
    id: "pricer-notes",
    rows: "5",
    value: pricer.notes,
    onInput: (event) => { pricer.notes = event.target.value; emit(); },
  })));
  const keywords = result.keywords;
  if (keywords.length) {
    main.append(h("section", { class: "card", id: "keyword-panel" },
      h("h2", null, "Detected from the description. Tap to add."),
      h("div", { class: "chips" }, keywords.map((rule) => button(rule.material || rule.phrases[0], {
        class: "chip",
        onClick: () => addKeyword(rule),
      }))),
      button("Add all detected", { onClick: () => keywords.forEach(addKeyword) }),
    ));
  }

  main.append(h("section", { class: "card" },
    h("h2", null, "Site visit"),
    h("h3", null, "Customer original request"),
    h("p", { class: "pre request", id: "customer-request" }, pricer.notes.trim() || "Paste the customer description above and it stays here while you are on site."),
    field("site-found", "What you found on site", h("textarea", {
      id: "site-found",
      value: pricer.siteFound,
      onInput: (event) => { pricer.siteFound = event.target.value; },
    })),
    h("h3", null, "Hidden or extra costs"),
    ...pricer.siteRows.map((row, index) => h("div", { class: "grid-site" },
      h("input", { id: `site-desc-${row.id}`, "aria-label": "Extra description", value: row.description, onInput: (event) => { row.description = event.target.value; emit(); } }),
      h("input", { id: `site-euro-${row.id}`, "aria-label": "Extra price in euro", inputmode: "decimal", value: row.euros, onInput: (event) => { row.euros = event.target.value; emit(); } }),
      button("Remove", { onClick: () => { pricer.siteRows.splice(index, 1); if (!pricer.siteRows.length) pricer.siteRows.push({ id: uid(), description: "", euros: "" }); emit(); } }),
    )),
    button("Add extra item", { onClick: () => { pricer.siteRows.push({ id: uid(), description: "", euros: "" }); emit(); } }),
  ));

  const error = eurosToCents(pricer.customEuros);
  main.append(h("section", { class: "total-bar", "aria-live": "polite" },
    h("p", null, `Base ${formatMoney(result.priced.baseCents, moneyOpts)}`),
    h("p", null, `Add-ons ${formatMoney(result.priced.fixedCents + result.priced.percentCents, moneyOpts)}`),
    h("p", null, `Site extras ${formatMoney(result.priced.siteCents, moneyOpts)}`),
    h("p", { class: "grand" }, `Total ${formatMoney(result.priced.totalCents, moneyOpts)}`),
    h("p", { class: "hint" }, `Guide spread ${formatMoney(Math.round(result.priced.totalCents * 0.92), moneyOpts)} to ${formatMoney(Math.round(result.priced.totalCents * 1.08), moneyOpts)}. A spread for discussion, not a promise.`),
    error.ok ? null : h("p", { class: "error", role: "alert" }, error.error),
    button("Send to quote", { class: "primary", onClick: () => send(result) }),
  ));
}

function num(id, label, value, set) {
  const parsed = eurosToCents(value);
  return field(id, label, h("input", {
    id, inputmode: "decimal", value,
    onInput: (event) => { set(event.target.value); emit(); },
  }), !parsed.ok && value !== "" ? parsed.error : "");
}

function calcBox(title, fields, extras, total) {
  const moneyOpts = { symbol: state.settings?.currencySymbol };
  return h("section", { class: "card calc" },
    h("h2", null, title),
    ...fields,
    h("div", { class: "checks" }, (extras || []).map((extra) => h("label", { class: "check" },
      h("input", { type: "checkbox", checked: Boolean(state.pricer.calcExtras?.[extra.id]), onChange: (event) => { state.pricer.calcExtras[extra.id] = event.target.checked; emit(); } }),
      h("span", null, `${extra.label} (${formatMoney(extra.amountCents, moneyOpts)})`),
    ))),
    h("p", { class: "grand" }, formatMoney(total, moneyOpts)),
  );
}

function addKeyword(rule) {
  if (rule.addonId) state.pricer.selected[rule.addonId] = true;
  emit();
}

function send(result) {
  const doc = newDocument("quote");
  const vat = state.settings?.vatRegistered ? Number(state.settings.defaultVatRate || 0) : 0;
  doc.lines = (result.lines.length ? result.lines : [{ id: uid(), description: "Work", quantity: 1, unit: "job", unitPriceCents: 0, discountType: "none", discountValue: 0 }])
    .map((line) => ({ ...line, vatRate: vat }));
  doc.jobDescription = state.pricer.notes || result.baseLabel || "";
  doc.notes = state.pricer.siteFound || "";
  const token = uid();
  beginDocument(doc, token);
  navigate(`documents/new?token=${token}`);
}
