import { button, copyText, field, h } from "../dom.js";
import { notify, saveTemplate, deleteTemplate, state, guardWrite } from "../store.js";
import { uid } from "../money.js";

const FILTERS = [["all", "All"], ["facebook", "Facebook"], ["marketplace", "Marketplace"], ["donedeal", "DoneDeal"], ["first", "First response"], ["follow-up", "Follow-up"], ["won", "Won"], ["review", "Review"], ["promo", "Seasonal"], ["payment", "Payment"]];

export function renderTemplates(main) {
  main.append(h("div", { class: "page-head" },
    h("h1", { id: "page-title", tabindex: "-1" }, "Message templates"),
    button("Add template", { class: "primary", onClick: () => { if (!guardWrite()) return; saveTemplate({ id: uid(), title: "New template", category: "first", text: "Hi [Name],\n\n" }); } }),
  ));
  main.append(h("p", { class: "hint" }, "Copy a message, then paste it into your own email or WhatsApp. Nothing is sent from this app. Placeholders such as [Name] and [Price] stay in the text until you replace them."));
  main.append(h("div", { class: "filters" }, FILTERS.map(([id, label]) => button(label, {
    class: state.filters.templates === id ? "chip is-on" : "chip",
    ariaPressed: state.filters.templates === id ? "true" : "false",
    onClick: () => { state.filters.templates = id; saveTemplate ? location.hash = "#/templates" : null; history.replaceState(null, "", "#/templates"); window.dispatchEvent(new HashChangeEvent("hashchange")); },
  }))));
  const rows = state.templates.filter((template) => state.filters.templates === "all" || template.category === state.filters.templates);
  if (!rows.length) main.append(h("p", { class: "muted" }, "No templates in this view."));
  for (const template of rows) main.append(templateCard(template));
}

function templateCard(template) {
  const draft = { ...template };
  return h("article", { class: "card" },
    field(`title-${template.id}`, "Title", h("input", { id: `title-${template.id}`, value: template.title, disabled: state.demo, onInput: (event) => { draft.title = event.target.value; } })),
    field(`cat-${template.id}`, "Category", h("select", { id: `cat-${template.id}`, disabled: state.demo, value: template.category, onChange: (event) => { draft.category = event.target.value; } },
      FILTERS.filter(([id]) => id !== "all").map(([id, label]) => h("option", { value: id, selected: template.category === id }, label)))),
    field(`text-${template.id}`, "Message", h("textarea", { id: `text-${template.id}`, rows: "8", value: template.text, disabled: state.demo, onInput: (event) => { draft.text = event.target.value; } })),
    h("div", { class: "button-row" },
      button("Copy", { class: "primary", onClick: async () => { const ok = await copyText(draft.text || template.text); notify(ok ? "Copied." : "Select the message and copy it."); } }),
      button("Save", { disabled: state.demo, onClick: () => saveTemplate(draft).catch((error) => notify(error.message)) }),
      button("Delete", { class: "danger", disabled: state.demo, onClick: () => deleteTemplate(template.id) }),
    ),
  );
}
