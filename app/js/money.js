/** Amounts are integer cents. Blank numeric input is treated as 0. */

export function roundHalfUp(value) {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value);
}

export function parseDecimal(raw) {
  if (raw == null) return { ok: true, value: 0, empty: true };
  const text = String(raw).trim().replace(",", ".");
  if (text === "") return { ok: true, value: 0, empty: true };
  if (!/^[+-]?(\d+(\.\d*)?|\.\d+)$/.test(text)) {
    return { ok: false, value: 0, empty: false, error: "Enter a number" };
  }
  const value = Number(text);
  if (!Number.isFinite(value)) {
    return { ok: false, value: 0, empty: false, error: "Enter a number" };
  }
  return { ok: true, value, empty: false };
}

export function eurosToCents(raw) {
  const parsed = parseDecimal(raw);
  if (!parsed.ok) return { ...parsed, cents: 0 };
  return { ...parsed, cents: roundHalfUp(parsed.value * 100) };
}

export function centsToInput(cents) {
  if (!Number.isFinite(cents)) return "";
  return (Math.round(cents) / 100).toFixed(2);
}

export function formatMoney(cents, options = {}) {
  const currency = options.currency || "EUR";
  const symbol = options.symbol;
  const safe = Number.isFinite(Number(cents)) ? Math.round(Number(cents)) : 0;
  const amount = safe / 100;
  if (symbol && symbol !== "€") {
    const number = new Intl.NumberFormat("en-IE", {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(amount);
    return `${symbol}${number}`;
  }
  try {
    return new Intl.NumberFormat("en-IE", {
      style: "currency",
      currency,
    }).format(amount);
  } catch {
    return `€${amount.toFixed(2)}`;
  }
}

export function formatDate(iso) {
  if (!iso) return "";
  const match = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return "";
  return `${match[3]}/${match[2]}/${match[1]}`;
}

export function todayISO(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function addDays(iso, days) {
  const [year, month, day] = String(iso).slice(0, 10).split("-").map(Number);
  const date = new Date(year, (month || 1) - 1, day || 1);
  date.setDate(date.getDate() + (Number(days) || 0));
  return todayISO(date);
}

export function uid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function hexToRgb(hex) {
  const value = String(hex || "").replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(value)) return [36, 48, 58];
  return [
    parseInt(value.slice(0, 2), 16),
    parseInt(value.slice(2, 4), 16),
    parseInt(value.slice(4, 6), 16),
  ];
}

export function sanitizeColor(hex) {
  return /^#[0-9a-fA-F]{6}$/.test(String(hex || "")) ? hex : "#0f766e";
}

export function contrastInk(hex) {
  const [r, g, b] = hexToRgb(hex).map((channel) => {
    const c = channel / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return luminance > 0.4 ? "#1a1814" : "#ffffff";
}

export function clone(value) {
  return structuredClone(value);
}
