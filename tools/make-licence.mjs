import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { signLicence } from "../app/js/licence.js";

const require = createRequire(import.meta.url);
globalThis.nacl = require("../app/vendor/nacl-fast.cjs");

function arg(name) {
  const index = process.argv.indexOf(name);
  return index === -1 ? "" : process.argv[index + 1] || "";
}

const keyPath = arg("--key");
const licensee = arg("--licensee");
const updatesUntil = arg("--updates-until");
if (!keyPath || !licensee || !/^\d{4}-\d{2}-\d{2}$/.test(updatesUntil)) {
  console.error("Usage: node tools/make-licence.mjs --key private/licence.key --licensee buyer@example.com --updates-until YYYY-MM-DD");
  process.exit(1);
}
const stored = JSON.parse(readFileSync(keyPath, "utf8"));
const secretKey = Buffer.from(stored.secretKey, "base64");
const today = new Date().toISOString().slice(0, 10);
const payload = {
  v: 1,
  product: "command-centre",
  licensee,
  issued: today,
  updatesUntil,
  id: randomBytes(9).toString("hex"),
};
process.stdout.write(`${signLicence(payload, secretKey)}\n`);
