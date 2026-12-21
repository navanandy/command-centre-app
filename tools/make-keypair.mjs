import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const nacl = require(resolve(here, "../app/vendor/nacl-fast.cjs"));
const target = process.argv[2];
if (!target) {
  console.error("Usage: node tools/make-keypair.mjs private/licence.key");
  process.exit(1);
}
const pair = nacl.sign.keyPair();
const secretKey = Buffer.from(pair.secretKey).toString("base64");
const publicKey = Buffer.from(pair.publicKey).toString("base64");
writeFileSync(target, `${JSON.stringify({ secretKey, publicKey }, null, 2)}\n`);
console.log(publicKey);
console.log("Public key printed above. Paste it into config.js as publicKey.");
console.log("The private key file is only on this computer. Do not commit it.");
