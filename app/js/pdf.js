import { FONT_BOLD_B64, FONT_REGULAR_B64 } from "./font-data.js";
import { formatDate, formatMoney, hexToRgb } from "./money.js";
import { REVERSE_CHARGE_NOTE, balanceCents, paidCents, paymentTermsText, priceDocument } from "./docs.js";

let jsPdfPromise;

function loadJsPdf() {
  if (globalThis.jspdf?.jsPDF) return Promise.resolve(globalThis.jspdf.jsPDF);
  if (!jsPdfPromise) {
    jsPdfPromise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = new URL("../vendor/jspdf.umd.min.js", import.meta.url).href;
      script.onload = () => resolve(globalThis.jspdf.jsPDF);
      script.onerror = () => reject(new Error("The PDF library did not load."));
      document.head.appendChild(script);
    });
  }
  return jsPdfPromise;
}

function money(cents, settings) {
  return formatMoney(cents, { currency: settings?.currency || "EUR", symbol: settings?.currencySymbol });
}

function wrap(doc, text, width) {
  const words = String(text || "").split(/\s+/).filter(Boolean);
  if (!words.length) return [""];
  const lines = [];
  let line = "";
  for (const word of words) {
    const trial = line ? `${line} ${word}` : word;
    if (doc.getTextWidth(trial) <= width) {
      line = trial;
      continue;
    }
    if (line) lines.push(line);
    if (doc.getTextWidth(word) <= width) line = word;
    else {
      let chunk = "";
      for (const char of word) {
        if (doc.getTextWidth(chunk + char) > width && chunk) {
          lines.push(chunk);
          chunk = char;
        } else chunk += char;
      }
      line = chunk;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function buildPdfModel(doc, settings, extras = {}) {
  const totals = priceDocument(doc);
  const paid = paidCents(doc);
  return {
    doc,
    settings,
    totals,
    paidCents: paid,
    balanceCents: Math.max(0, totals.totalCents - paid),
    demo: Boolean(extras.demo),
    logo: extras.logo || null,
    terms: paymentTermsText(doc, settings),
  };
}

export function drawPdf(doc, model) {
  doc.addFileToVFS("SourceSans3-Regular.ttf", FONT_REGULAR_B64);
  doc.addFont("SourceSans3-Regular.ttf", "SourceSans3", "normal");
  doc.addFileToVFS("SourceSans3-Semibold.ttf", FONT_BOLD_B64);
  doc.addFont("SourceSans3-Semibold.ttf", "SourceSans3", "bold");
  const settings = model.settings || {};
  const record = model.doc;
  const [r, g, b] = hexToRgb(settings.accentColor);
  const pageWidth = 210;
  const left = 14;
  const right = pageWidth - 14;
  const width = right - left;
  let y = 16;

  const newPage = () => {
    doc.addPage();
    y = 18;
    doc.setFont("SourceSans3", "normal");
    doc.setFontSize(9);
    doc.setTextColor(80);
    doc.text(`${settings.businessName || "Quote"}  ·  ${record.number || "Draft"}`, left, y);
    y = 26;
  };
  const ensure = (need) => {
    if (y + need > 280) newPage();
  };

  doc.setFont("SourceSans3", "bold");
  doc.setFontSize(16);
  doc.setTextColor(26, 24, 20);
  let textLeft = left;
  if (model.logo?.dataUrl) {
    try {
      const logoW = 22;
      const logoH = model.logo.height && model.logo.width ? 22 * (model.logo.height / model.logo.width) : 22;
      doc.addImage(model.logo.dataUrl, left, y - 2, logoW, Math.min(logoH, 24));
      textLeft = left + logoW + 4;
    } catch {
      textLeft = left;
    }
  }
  const businessLines = [
    settings.businessName || "",
    settings.contactName || "",
    settings.address || "",
    [settings.phone, settings.email].filter(Boolean).join("  ·  "),
    settings.website || "",
    settings.vatRegistered && settings.vatNumber ? `VAT ${settings.vatNumber}` : "",
    settings.companyNumber ? `Company no. ${settings.companyNumber}` : "",
  ].flatMap((line) => String(line).split("\n")).filter(Boolean);
  let by = y + 2;
  businessLines.forEach((line, index) => {
    doc.setFont("SourceSans3", index === 0 ? "bold" : "normal");
    doc.setFontSize(index === 0 ? 15 : 9);
    doc.text(line, textLeft, by);
    by += index === 0 ? 6 : 4;
  });

  doc.setFont("SourceSans3", "bold");
  doc.setFontSize(16);
  doc.setTextColor(r, g, b);
  const title = record.type === "invoice" ? "INVOICE" : "QUOTE";
  doc.text(title, right, y + 2, { align: "right" });
  doc.setFont("SourceSans3", "normal");
  doc.setFontSize(10);
  doc.setTextColor(40);
  const meta = [
    record.number || "Draft",
    record.issueDate ? `Date ${formatDate(record.issueDate)}` : "",
    record.type === "quote" && record.validUntil ? `Valid until ${formatDate(record.validUntil)}` : "",
    record.type === "invoice" && record.dueDate ? `Due ${formatDate(record.dueDate)}` : "",
  ].filter(Boolean);
  meta.forEach((line, index) => doc.text(line, right, y + 9 + index * 4.5, { align: "right" }));
  y = Math.max(by, y + 12 + meta.length * 4.5) + 4;
  doc.setDrawColor(r, g, b);
  doc.setLineWidth(0.6);
  doc.line(left, y, right, y);
  y += 8;

  doc.setFont("SourceSans3", "bold");
  doc.setFontSize(9);
  doc.setTextColor(r, g, b);
  doc.text("Customer", left, y);
  y += 5;
  doc.setFont("SourceSans3", "normal");
  doc.setTextColor(26, 24, 20);
  const customer = record.customer || {};
  const customerLines = [customer.name, customer.address, customer.eircode, [customer.phone, customer.email].filter(Boolean).join("  ·  ")]
    .flatMap((line) => String(line || "").split("\n")).filter(Boolean);
  customerLines.forEach((line) => {
    doc.text(line, left, y);
    y += 4.2;
  });
  if (customer.siteAddress && customer.siteAddress !== customer.address) {
    y += 1;
    doc.setFont("SourceSans3", "bold");
    doc.text("Site", left, y);
    y += 4.2;
    doc.setFont("SourceSans3", "normal");
    String(customer.siteAddress).split("\n").forEach((line) => {
      doc.text(line, left, y);
      y += 4.2;
    });
  }
  if (record.jobDescription) {
    y += 2;
    doc.setFont("SourceSans3", "bold");
    doc.text("Work", left, y);
    y += 4.5;
    doc.setFont("SourceSans3", "normal");
    wrap(doc, record.jobDescription, width).forEach((line) => {
      ensure(6);
      doc.text(line, left, y);
      y += 4.2;
    });
  }
  y += 3;
  const columns = [78, 16, 18, 26, 16, 28];
  const heads = ["Description", "Qty", "Unit", "Price", "VAT", "Amount"];
  const aligns = ["left", "right", "left", "right", "right", "right"];
  const drawHead = () => {
    ensure(12);
    doc.setFillColor(r, g, b);
    doc.rect(left, y - 4, width, 7, "F");
    doc.setTextColor(255);
    doc.setFont("SourceSans3", "bold");
    doc.setFontSize(8);
    let x = left;
    heads.forEach((head, index) => {
      const pad = aligns[index] === "right" ? columns[index] - 1 : 1;
      doc.text(head, x + pad, y, { align: aligns[index] === "right" ? "right" : "left" });
      x += columns[index];
    });
    y += 6;
    doc.setTextColor(26, 24, 20);
    doc.setFont("SourceSans3", "normal");
  };
  drawHead();
  for (const line of model.totals.lines) {
    const description = wrap(doc, line.description || "—", columns[0] - 2);
    const rowH = Math.max(6, description.length * 4.2);
    if (y + rowH > 276) {
      newPage();
      drawHead();
    }
    let x = left;
    description.forEach((part, index) => doc.text(part, x + 1, y + index * 4.2));
    const cells = [
      "",
      String(line.quantity),
      line.unit || "",
      money(line.unitPriceCents, settings),
      `${line.vatRate}%`,
      money(line.netCents, settings),
    ];
    cells.forEach((cell, index) => {
      if (index === 0) { x += columns[index]; return; }
      const pad = aligns[index] === "right" ? columns[index] - 1 : 1;
      doc.text(cell, x + pad, y, { align: aligns[index] === "right" ? "right" : "left" });
      x += columns[index];
    });
    y += rowH;
  }

  y += 2;
  const totals = [];
  totals.push(["Subtotal", money(model.totals.netCents, settings)]);
  if (model.totals.discountCents) totals.push(["Discounts", money(model.totals.discountCents, settings)]);
  for (const vat of model.totals.vatByRate) totals.push([`VAT ${vat.rate}%`, money(vat.amountCents, settings)]);
  if (record.vatReverseCharge) totals.push(["VAT", money(0, settings)]);
  totals.push(["Total", money(model.totals.totalCents, settings)]);
  if (record.type === "quote" && Number(record.depositPercent) > 0) {
    totals.push([`Deposit ${record.depositPercent}%`, money(Math.round(model.totals.totalCents * record.depositPercent / 100), settings)]);
  }
  if (record.type === "invoice") {
    totals.push(["Paid", money(model.paidCents, settings)]);
    totals.push(["Balance", money(model.balanceCents, settings)]);
  }
  for (const [label, value] of totals) {
    ensure(7);
    const strong = label === "Total" || label === "Balance";
    doc.setFont("SourceSans3", strong ? "bold" : "normal");
    if (strong) doc.setTextColor(r, g, b);
    else doc.setTextColor(40);
    doc.text(label, right - 42, y, { align: "right" });
    doc.text(value, right, y, { align: "right" });
    y += 5;
  }
  doc.setTextColor(26, 24, 20);
  doc.setFont("SourceSans3", "normal");
  doc.setFontSize(9);
  const notes = [];
  if (model.terms) notes.push(model.terms);
  if (record.vatReverseCharge) notes.push(REVERSE_CHARGE_NOTE);
  if (record.type === "invoice" && settings.bankOnInvoices && (settings.iban || settings.bic)) {
    notes.push(["Bank", settings.iban, settings.bic ? `BIC ${settings.bic}` : ""].filter(Boolean).join("\n"));
  }
  if (record.footer) notes.push(record.footer);
  if (record.notes) notes.push(record.notes);
  if ((record.payments || []).length) {
    notes.push(`Payments: ${record.payments.map((payment) => `${formatDate(payment.date)} ${money(payment.amountCents, settings)} (${payment.method})`).join("; ")}`);
  }
  y += 4;
  for (const block of notes) {
    for (const paragraph of String(block).split("\n")) {
      for (const line of wrap(doc, paragraph, width)) {
        ensure(6);
        doc.text(line, left, y);
        y += 4.2;
      }
    }
    y += 1.5;
  }

  const pages = doc.getNumberOfPages();
  for (let page = 1; page <= pages; page += 1) {
    doc.setPage(page);
    doc.setFont("SourceSans3", "normal");
    doc.setFontSize(8);
    doc.setTextColor(90);
    doc.text(`Page ${page} of ${pages}`, right, 290, { align: "right" });
    if (model.demo) {
      doc.setFont("SourceSans3", "bold");
      doc.setFontSize(42);
      doc.setTextColor(190);
      try {
        doc.setGState(new doc.GState({ opacity: 0.18 }));
      } catch { /* older viewers still show the grey word */ }
      doc.text("DEMO", pageWidth / 2, 160, { align: "center", angle: 32 });
      try { doc.setGState(new doc.GState({ opacity: 1 })); } catch { /* ignore */ }
    }
  }
  return doc;
}

export async function pdfBlob(model) {
  const JsPDF = await loadJsPdf();
  const doc = new JsPDF({ unit: "mm", format: "a4", compress: true });
  drawPdf(doc, model);
  return doc.output("blob");
}

export function pdfFilename(doc) {
  const kind = doc.type === "invoice" ? "Invoice" : "Quote";
  const number = (doc.number || "draft").replace(/[^\w.-]+/g, "-");
  return `${kind}-${number}.pdf`;
}
