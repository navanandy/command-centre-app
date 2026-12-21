import { balanceCents, effectiveStatus, outstandingCents, revenueSummary } from "../docs.js";
import { button, empty, h } from "../dom.js";
import { formatDate, formatMoney, todayISO } from "../money.js";
import { navigate, state } from "../store.js";

function sourceLabel(id) {
  return state.settings?.leadSources?.find((item) => item.id === id)?.label || id || "Unknown";
}

export function renderDashboard(main) {
  const today = todayISO();
  const leads = state.leads;
  const active = leads.filter((lead) => lead.status === "new" || lead.status === "quoted").length;
  const won = leads.filter((lead) => lead.status === "won").length;
  const pipeline = leads.filter((lead) => lead.status === "quoted").reduce((sum, lead) => sum + (Number(lead.quoteCents) || 0), 0);
  const outstanding = outstandingCents(state.documents, today);
  const hot = leads.filter((lead) => lead.priority === "high" && (lead.status === "new" || lead.status === "follow-up"));
  const due = leads.filter((lead) => lead.followUpDate && lead.followUpDate <= today && !["won", "lost"].includes(lead.status));
  const sources = new Map();
  for (const lead of leads) sources.set(lead.source, (sources.get(lead.source) || 0) + 1);
  const overdue = state.documents.filter((doc) => doc.type === "invoice" && effectiveStatus(doc, today) === "overdue");
  const year = revenueSummary(state.documents, today, "year");

  const tile = (label, value, filter) => button(label, {
    class: "tile",
    onClick: () => {
      state.filters.leads = filter;
      navigate(filter === "outstanding" ? "documents?docs=outstanding" : `leads?filter=${filter}`);
    },
  });
  // button() only puts label as text. Build tiles manually.
  const tiles = h("div", { class: "tiles" },
    tileBlock("Total leads", String(leads.length), () => jumpLeads("all")),
    tileBlock("Active", String(active), () => jumpLeads("active")),
    tileBlock("Won", String(won), () => jumpLeads("won")),
    tileBlock("Pipeline", formatMoney(pipeline, moneyOpts()), () => jumpLeads("quoted")),
    tileBlock("Outstanding", formatMoney(outstanding, moneyOpts()), () => {
      state.filters.docs = "outstanding";
      navigate("documents?docs=outstanding");
    }),
  );
  main.append(h("h1", { id: "page-title", tabindex: "-1" }, "Dashboard"), tiles);

  main.append(h("div", { class: "dash-grid" },
    section("Hot leads", hot.length ? hot.map(leadRow) : [h("p", { class: "muted" }, "No hot leads.")]),
    section("Follow-up due", due.length ? due.map(leadRow) : [h("p", { class: "muted" }, "Nothing due today.")]),
  ));
  const sourceRows = [...sources.entries()].sort((a, b) => b[1] - a[1]);
  main.append(h("div", { class: "dash-grid" },
    section("Source breakdown", sourceRows.length ? sourceRows.map(([id, count]) => h("p", { class: "split" }, h("span", null, sourceLabel(id)), h("strong", null, String(count)))) : [h("p", { class: "muted" }, "No leads yet.")]),
    section("Overdue invoices", overdue.length ? overdue.map((doc) => h("p", { class: "split" },
      h("span", null, `${doc.number || "Invoice"} · ${doc.customer?.name || "Customer"}`),
      h("strong", null, formatMoney(balanceCents(doc), moneyOpts())),
    )) : [h("p", { class: "muted" }, "No overdue invoices.")]),
  ));
  main.append(h("p", { class: "muted" }, `This year: quoted ${formatMoney(year.quotedCents, moneyOpts())}, invoiced ${formatMoney(year.invoicedCents, moneyOpts())}, paid ${formatMoney(year.paidCents, moneyOpts())}.`));
  if (!leads.length) main.append(empty("No leads yet", "Add a lead, or price a job and send it to a quote."));
}

function moneyOpts() {
  return { currency: state.settings?.currency, symbol: state.settings?.currencySymbol };
}

function jumpLeads(filter) {
  state.filters.leads = filter;
  navigate(`leads?filter=${filter}`);
}

function tileBlock(label, value, onClick) {
  return h("button", { type: "button", class: "tile", onClick },
    h("span", { class: "tile-label" }, label),
    h("strong", { class: "tile-value" }, value),
  );
}

function section(title, nodes) {
  return h("section", { class: "card" }, h("h2", null, title), ...nodes);
}

function leadRow(lead) {
  return h("button", { type: "button", class: "link-row", onClick: () => navigate(`leads?edit=${lead.id}`) },
    h("span", null, `${lead.name} · ${lead.jobType || "Job"}`),
    h("span", { class: "muted" }, `${sourceLabel(lead.source)} · ${lead.status}${lead.followUpDate ? ` · ${formatDate(lead.followUpDate)}` : ""}`),
  );
}
