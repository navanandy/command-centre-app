# Command Centre

Offline quotes and invoices for roofers, builders and property maintenance. It is a static site: HTML, CSS and JavaScript, with no build step and no server. Data stays in the browser.

The product name, price text, buy link, support email and licence public key live in `config.js`.

## Run it locally

From this folder:

```bash
python3 -m http.server 8080
```

Open `http://localhost:8080/` for the sales page and `http://localhost:8080/app/` for the app. Do not open the files directly. Modules and the service worker need HTTP.

The first screen is a demo with fictional sample customers. It is read only. Enter a licence key to set up a real business.

## Terms on quotes

The quote and invoice terms boxes start empty, in setup and in Settings. Placeholder text asks you to add your own wording if you want it. You are responsible for the terms and claims on your own quotes and invoices. The app does not supply that wording.

## Licence keys

A key is checked in the browser with Ed25519. Nothing is sent to a server. A valid key unlocks that copy of the app for good. `updatesUntil` is shown in Settings as the included period of updates and support. It is not enforced. The same key may be used on up to three devices by honour.

Client-side checks can be bypassed by a determined person. That is an accepted limit of this product. There is no obfuscation and no licence server.

The private key is not in this repo. `private/` and `*.key` are gitignored.

Generate a keypair on your own computer:

```bash
node tools/make-keypair.mjs private/licence.key
```

The command prints a public key. Paste it into `publicKey` in `config.js`. Keep `private/licence.key` offline.

After a sale, create a key (Node 20 or newer):

```bash
node tools/make-licence.mjs --key private/licence.key --licensee "buyer@example.com" --updates-until 2027-12-09
```

Send the printed line to the buyer. They paste it into the app. The public key currently in `config.js` matches a private key that was created for development and was not committed. Before selling, generate your own keypair and replace the public key.

## Backup and the old one-page app

Settings can export one JSON file named `command-centre-backup-YYYY-MM-DD.json`. Import offers replace or merge, and asks you to download the current data first. A file that is not valid JSON, or that was written by a newer version, is rejected and the data already on the device is left as it is.

To bring records across from the old single-file app, open that app, paste `tools/v1-export-console.js` into the browser console, and save the copied JSON. Import it from Settings here. This repo does not change the old app. Old footer text that made a cover or workmanship claim is dropped on import so the terms box stays empty until you write your own.

## Tests

```bash
npm test
```

GitHub Actions runs the same tests on push (`.github/workflows/test.yml`). No install is required. The PDF library is jsPDF 2.5.2 (MIT) and the signature checker is tweetnacl 1.0.3 (public domain). Both are vendored under `app/vendor/`.

## Hosting

The pages use relative URLs so they work on a GitHub Pages project site such as `https://<user>.github.io/<repo>/`.

To publish later, in the repository settings choose Pages, deploy from the `main` branch, and use the root folder. Do not enable that until you intend the site to be public. This project is not deployed from here.

The service worker caches the app shell and only switches to a new version when you tap Reload, so a quote is not disturbed mid-edit.

## Money and numbers

Amounts are stored as integer cents. Each line is rounded to the cent, then the lines are summed. VAT is rounded per line after discounts.

Quote numbers look like `Q-2026-0001` and invoice numbers like `INV-2026-0001`. Drafts do not take a number. The next number is assigned inside one IndexedDB transaction. The sequence does not skip or reuse a number by itself. It restarts at 0001 in January only if you turn that on. You can set the next number when you move from another system, but you cannot reuse a number that is already on a document.

A percentage change in the price book rounds amounts of €20 or more to the nearest €5, and smaller rates to the nearest 5 cents, so a per-slate price stays usable.
