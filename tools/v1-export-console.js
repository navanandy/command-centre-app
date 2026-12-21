/**
 * Paste this into the browser console on the old one-page quoting app.
 * It copies a JSON file's contents. Save that text as v1-export.json
 * and import it from Settings in this app. Do not edit the old app's files.
 */
copy(JSON.stringify({
  ecc_leads: JSON.parse(localStorage.getItem("ecc_leads") || "[]"),
  ecc_rates: JSON.parse(localStorage.getItem("ecc_rates") || "{}"),
  ecc_docs: JSON.parse(localStorage.getItem("ecc_docs") || "[]"),
  ecc_company: JSON.parse(localStorage.getItem("ecc_company") || "null"),
}));
