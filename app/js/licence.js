const PRODUCT = "command-centre";

export function bytesToBase64Url(bytes) {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 1) binary += String.fromCharCode(bytes[index]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64UrlToBytes(value) {
  const text = String(value || "");
  if (!/^[A-Za-z0-9_-]+$/.test(text)) throw new Error("bad");
  const pad = text.length % 4 === 0 ? "" : "=".repeat(4 - (text.length % 4));
  const base64 = text.replace(/-/g, "+").replace(/_/g, "/") + pad;
  const binary = atob(base64);
  const out = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) out[index] = binary.charCodeAt(index);
  return out;
}

export function base64ToBytes(value) {
  const binary = atob(String(value || ""));
  const out = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) out[index] = binary.charCodeAt(index);
  return out;
}

export function loadNacl() {
  if (globalThis.nacl?.sign?.detached) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = new URL("../vendor/nacl-fast.min.js", import.meta.url).href;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("The signature checker did not load."));
    document.head.appendChild(script);
  });
}

export function signLicence(payload, secretKeyBytes) {
  const nacl = globalThis.nacl;
  if (!nacl?.sign?.detached) throw new Error("Signature library is not loaded.");
  const bytes = new TextEncoder().encode(JSON.stringify(payload));
  const signature = nacl.sign.detached(bytes, secretKeyBytes);
  return `CC1-${bytesToBase64Url(bytes)}.${bytesToBase64Url(signature)}`;
}

export function verifyLicenceKey(key, publicKeyBytes) {
  const text = String(key || "").trim();
  const match = text.match(/^CC1-([A-Za-z0-9_-]+)\.([A-Za-z0-9_-]+)$/);
  if (!match) {
    return { ok: false, error: "That key is not in the right format. It should start with CC1-." };
  }
  let payloadBytes;
  let signature;
  try {
    payloadBytes = base64UrlToBytes(match[1]);
    signature = base64UrlToBytes(match[2]);
  } catch {
    return { ok: false, error: "That key is malformed and could not be read." };
  }
  const nacl = globalThis.nacl;
  if (!nacl?.sign?.detached?.verify) {
    return { ok: false, error: "The signature checker is not loaded." };
  }
  let valid = false;
  try {
    valid = nacl.sign.detached.verify(payloadBytes, signature, publicKeyBytes);
  } catch {
    valid = false;
  }
  if (!valid) {
    return { ok: false, error: "That key is not valid. Check you copied the whole key." };
  }
  let payload;
  try {
    payload = JSON.parse(new TextDecoder().decode(payloadBytes));
  } catch {
    return { ok: false, error: "That key is malformed and could not be read." };
  }
  if (!payload || payload.v !== 1 || payload.product !== PRODUCT) {
    return { ok: false, error: "That key is for a different product." };
  }
  if (!payload.licensee || !payload.updatesUntil || !payload.issued || !payload.id) {
    return { ok: false, error: "That key is missing details and was rejected." };
  }
  return { ok: true, payload };
}
