import { button, empty, field, h, readFile } from "../dom.js";
import { downloadText } from "../dom.js";
import { eurosToCents, formatMoney, todayISO, uid } from "../money.js";
import { leadsToCsv } from "../backup.js";
import { deleteLead, deleteOpportunity, guardWrite, navigate, newDocument, notify, saveLead, saveOpportunity, beginDocument, state } from "../store.js";

const FILTERS = [["all", "All"], ["new", "New"], ["quoted", "Quoted"], ["won", "Won"], ["lost", "Lost"], ["follow-up", "Follow-up"], ["active", "Active"]];

function sourceLabel(id) {
  return state.settings?.leadSources?.find((item) => item.id === id)?.label || id || "Direct";
}

export function renderLeads(main, route) {
  if (route.params.filter) state.filters.leads = route.params.filter;
  const editing = route.params.edit ? state.leads.find((lead) => lead.id === route.params.edit) : null;
  main.append(
    h("div", { class: "page-head" },
      h("h1", { id: "page-title", tabindex: "-1" }, "Leads"),
      button("Add lead", { class: "primary", onClick: () => navigate("leads?edit=new") }),
    ),
    h("div", { class: "filters", role: "toolbar", "aria-label": "Lead status" },
      FILTERS.map(([id, label]) => button(label, {
        class: state.filters.leads === id ? "chip is-on" : "chip",
        ariaPressed: state.filters.leads === id ? "true" : "false",
        onClick: () => { state.filters.leads = id; navigate(`leads?filter=${id}`); },
      })),
    ),
    field("lead-search", "Search leads", h("input", {
      id: "lead-search", type: "search", value: state.filters.leadQuery,
      onInput: (event) => { state.filters.leadQuery = event.target.value; },
      onChange: () => navigate(location.hash.replace(/^#\/?/, "")),
    })),
  );
  const query = state.filters.leadQuery.trim().toLowerCase();
  const rows = state.leads.filter((lead) => {
    if (state.filters.leads === "active" && !(lead.status === "new" || lead.status === "quoted")) return false;
    if (!["all", "active"].includes(state.filters.leads) && lead.status !== state.filters.leads) return false;
    if (!query) return true;
    return [lead.name, lead.phone, lead.location, lead.jobType, lead.notes].join(" ").toLowerCase().includes(query);
  });
  if (!rows.length) main.append(empty("No leads in this view", "Add a lead or clear the filter."));
  else main.append(h("div", { class: "stack" }, rows.map((lead) => leadCard(lead))));
  main.append(
    h("div", { class: "button-row" },
      button("Export leads CSV", { onClick: () => { if (!guardWrite()) return; downloadText(`leads-${todayISO()}.csv`, leadsToCsv(state.leads), "text/csv"); } }),
      button("Opportunities", { onClick: () => navigate("leads?view=opportunities") }),
    ),
  );
  if (route.params.view === "opportunities") main.append(renderOpportunities());
  if (route.params.edit) main.append(renderLeadForm(editing || { id: "", source: "direct", name: "", phone: "", email: "", jobType: "", location: "", quoteCents: 0, notes: "", priority: "normal", status: "new", followUpDate: "" }));
}

function leadCard(lead) {
  const docs = state.documents.filter((doc) => doc.leadId === lead.id);
  return h("article", { class: "card" },
    h("div", { class: "split" },
      h("h2", null, lead.name),
      h("span", { class: `status status-${lead.status}` }, lead.status),
    ),
    h("p", null, `${sourceLabel(lead.source)} · ${lead.jobType || "Job"} · ${lead.location || "No location"}`),
    h("p", null, formatMoney(lead.quoteCents || 0, { symbol: state.settings?.currencySymbol })),
    h("p", { class: "muted" }, `Priority ${lead.priority}${lead.followUpDate ? ` · follow-up ${lead.followUpDate.split("-").reverse().join("/")}` : ""}`),
    docs.length ? h("p", null, docs.map((doc) => doc.number || doc.type).join(", ")) : null,
    h("div", { class: "button-row" },
      button(lead.priority === "high" ? "High priority on" : "Mark high priority", {
        ariaPressed: lead.priority === "high" ? "true" : "false",
        onClick: () => saveLead({ ...lead, priority: lead.priority === "high" ? "normal" : "high" }).catch((error) => notify(error.message)),
      }),
      button("Edit", { onClick: () => navigate(`leads?edit=${lead.id}`) }),
      button("Create quote", { class: "primary", onClick: () => openQuote(lead) }),
      h("label", { class: "inline" }, "Status", h("select", {
        "aria-label": `Status for ${lead.name}`,
        value: lead.status,
        onChange: (event) => saveLead({ ...lead, status: event.target.value }).catch((error) => notify(error.message)),
      }, ["new", "quoted", "won", "lost", "follow-up"].map((status) => h("option", { value: status, selected: lead.status === status }, status)))),
      button("Delete", { class: "danger", onClick: () => deleteLead(lead.id).catch((error) => notify(error.message)) }),
    ),
  );
}

function openQuote(lead) {
  const doc = newDocument("quote", lead);
  const token = uid();
  beginDocument(doc, token);
  navigate(`documents/new?token=${token}`);
}

function renderLeadForm(lead) {
  const draft = { ...lead };
  const set = (key) => (event) => { draft[key] = event.target.value; };
  return h("form", { class: "card", onSubmit: (event) => { event.preventDefault(); const parsed = eurosToCents(draft.quoteEuros ?? ((draft.quoteCents || 0) / 100)); saveLead({ ...draft, quoteCents: parsed.cents }).then(() => navigate("leads")).catch((error) => notify(error.message)); } },
    h("h2", null, lead.id ? "Edit lead" : "New lead"),
    field("lead-source", "Source", h("select", { id: "lead-source", value: draft.source, onChange: set("source") },
      (state.settings?.leadSources || []).map((source) => h("option", { value: source.id, selected: source.id === draft.source }, source.label)))),
    field("lead-name", "Name", h("input", { id: "lead-name", required: "true", value: draft.name, onInput: set("name") })),
    field("lead-phone", "Phone", h("input", { id: "lead-phone", value: draft.phone || "", onInput: set("phone") })),
    field("lead-email", "Email", h("input", { id: "lead-email", type: "email", value: draft.email || "", onInput: set("email") })),
    field("lead-job", "Job type", h("input", { id: "lead-job", value: draft.jobType || "", onInput: set("jobType") })),
    field("lead-location", "Location", h("input", { id: "lead-location", value: draft.location || "", onInput: set("location") })),
    field("lead-quote", "Quote value (euro)", h("input", { id: "lead-quote", inputmode: "decimal", value: ((draft.quoteCents || 0) / 100).toFixed(2), onInput: (event) => { draft.quoteEuros = event.target.value; } })),
    field("lead-priority", "Priority", h("select", { id: "lead-priority", value: draft.priority, onChange: set("priority") }, ["low", "normal", "high"].map((item) => h("option", { value: item, selected: item === draft.priority }, item)))),
    field("lead-status", "Status", h("select", { id: "lead-status", value: draft.status, onChange: set("status") }, ["new", "quoted", "won", "lost", "follow-up"].map((item) => h("option", { value: item, selected: item === draft.status }, item)))),
    field("lead-follow", "Follow-up date", h("input", { id: "lead-follow", type: "date", value: draft.followUpDate || "", onInput: set("followUpDate") })),
    field("lead-notes", "Notes", h("textarea", { id: "lead-notes", value: draft.notes || "", onInput: set("notes") })),
    h("div", { class: "button-row" },
      h("button", { type: "submit", class: "primary" }, "Save lead"),
      button("Cancel", { onClick: () => navigate("leads") }),
      lead.id ? button("Delete", { class: "danger", onClick: () => deleteLead(lead.id).then(() => navigate("leads")) }) : null,
    ),
  );
}

function renderOpportunities() {
  const draft = { reference: "", address: "", note: "" };
  return h("section", { class: "card" },
    h("h2", null, "Opportunities"),
    h("p", { class: "hint" }, "A private list for planning references or addresses you want to chase. It is not a live feed."),
    ...state.opportunities.map((item) => h("article", { class: "subcard" },
      h("p", null, h("strong", null, item.reference || "Note"), ` · ${item.address}`),
      item.note ? h("p", null, item.note) : null,
      h("div", { class: "button-row" },
        button("Turn into lead", { class: "primary", onClick: () => saveLead({ source: "direct", name: "New lead", phone: "", email: "", jobType: "", location: item.address, quoteCents: 0, notes: `${item.reference} ${item.note}`.trim(), priority: "normal", status: "new", followUpDate: "" }).then((lead) => lead && navigate(`leads?edit=${lead.id}`)) }),
        button("Delete", { class: "danger", onClick: () => deleteOpportunity(item.id) }),
      ),
    )),
    field("opp-ref", "Reference", h("input", { id: "opp-ref", onInput: (event) => { draft.reference = event.target.value; } })),
    field("opp-address", "Address", h("input", { id: "opp-address", onInput: (event) => { draft.address = event.target.value; } })),
    field("opp-note", "Note", h("textarea", { id: "opp-note", onInput: (event) => { draft.note = event.target.value; } })),
    button("Save opportunity", { class: "primary", onClick: () => saveOpportunity(draft).catch((error) => notify(error.message)) }),
  );
}
