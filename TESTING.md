# Manual test script

Run the site from the repo root with `python3 -m http.server 8080` and open `http://localhost:8080/`. Repeat the main path on iPhone Safari, Android Chrome and desktop Chrome. The unit tests in `tests/` cover the money, numbering, licence, backup and v1 import rules.

1. Dashboard shows Total leads, Active, Won, Pipeline and Outstanding. Hot leads and the source breakdown change when a lead is edited. Tiles open the matching list.
2. Add, edit, filter, search, change status and delete a lead. Create a quote from a lead.
3. Slate calculator: 500 slates at 1.30 is €650.00. Flat roof: 20 m² at 130 is €2,600.00. Garden and day-rate calculators follow the sample rates, including a steel-frame rate.
4. Add-ons are grouped. Tick them, add a custom extra and the contingency percent. The total updates.
5. Paste “lead flashing” and “fascia” into the notes. Chips appear. Tapping one ticks that extra. The original text stays in the site-visit panel.
6. Add a hidden-cost row. It is included in the total.
7. Outstanding on the dashboard equals the balances of issued invoices, including part payments.
8. First launch shows the setup wizard. After a licence key and setup, the business name, logo, VAT number, VAT rate and any terms you typed appear on a quote PDF. The terms boxes start empty.
9. Enter only the business name, skip the other steps, and still create a document.
10. Edit, add and delete a price, an add-on and a calculator rate. Sample rows are marked. Reset to sample works. A saved document keeps its old prices.
11. Download a PDF. It has the logo, business details, customer, lines, VAT by rate, totals, your terms if you wrote any, and a page number. Euro and Irish fadas render (try Seán and Áine).
12. Send two quotes. Numbers are Q-year-0001 then 0002 with no gap. A draft has no number. Two quick issues do not share a number.
13. Convert a sent quote. The invoice gets the next invoice number, the quote shows converted, and the lead moves to Won. Deposit and balance invoices can be created from the same quote.
14. Record a part payment. Status and outstanding update. An unpaid invoice past its due date shows Overdue.
15. Export a backup, clear the site data in the browser, import the file, and confirm leads, documents, prices, settings and the logo match.
16. Import a text file that is not JSON. An error is shown and the existing data is unchanged.
17. Install the app, turn on airplane mode, and open it from the home screen. Create a lead, save a quote, make a PDF, record a payment and export a backup.
18. Install to the home screen on iPhone (Share, Add to Home Screen) and Android (Install app). It opens full screen.
19. Before a key is entered, the demo banner is visible, sample names are fictional, saving and backup and PDF download explain that a key is required, and Preview PDF shows a DEMO watermark.
20. A valid key unlocks the app, remains after reload and offline, and Settings shows the licensee and the updates-until date. A tampered key, a wrong product and a malformed key each show an error.
21. The landing page has the pitch, Try the demo, a Buy button whose address comes from `config.js`, the price placeholders, FAQ and footer links. It does not claim cover or a promise of workmanship, and it has no phone number.
22. Search the repo for the old business name, a personal phone number, a personal email, an API key and the old default footer sentence. None should be present.
23. Lighthouse mobile on `/app/`: installable, Performance, Accessibility and Best Practices at 90 or above.
24. Open the site from a sub-path such as `/command-centre/`. Links, the manifest and the service worker still load. GitHub Pages steps are in the README. Do not turn on public hosting until you mean to.
25. `npm test` passes. The GitHub Actions workflow `.github/workflows/test.yml` runs the same tests.
