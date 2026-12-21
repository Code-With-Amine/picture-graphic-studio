/**
 * Orders. There is no orders table in the shop: a customer's order is a WhatsApp message built in the
 * browser, and the owner confirms it in the chat. The print studio therefore works from a PRINT JOB the
 * administrator creates — optionally pre-filled from a pasted order message — that lists which approved
 * artwork, in which size, how many. No customer details are ever read or stored.
 */
import type { PlannedSheet, SheetPlan } from "./plan";
import { PdfBuilder, ascii, pdfDate, pdfText } from "./pdf/writer";
import type { SheetFormatId } from "./types";
import { formatSizeMm } from "./units";

export interface ParsedOrderLine {
  index: number;
  name: string;
  variantLabel: string;
  quantity: number;
  /** A personalised request: the customer's own artwork, not a catalogue design. */
  personalised: boolean;
}

/** Reads the message the shop builds (`buildOrderMessage`); everything that is not an item line is ignored. */
export function parseOrderMessage(text: string): ParsedOrderLine[] {
  const lines = text.split(/\r?\n/);
  const out: ParsedOrderLine[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = /^\s*(\d{1,3})\.\s+\*(.+?)\*(?:\s+[—–-]\s+(.+?))?\s*$/.exec(lines[i]);
    if (!m) continue;
    const item: ParsedOrderLine = { index: Number(m[1]), name: m[2].trim(), variantLabel: (m[3] ?? "").trim(), quantity: 1, personalised: false };
    for (let j = i + 1; j < lines.length && !/^\s*\d{1,3}\.\s+\*/.test(lines[j]); j++) {
      const q = /^\s+(\d{1,4})\s+[×x]\s+/.exec(lines[j]);
      if (q) item.quantity = Number(q[1]);
      if (/^\s+Personalised\s+\w+\s+request/i.test(lines[j])) item.personalised = true;
    }
    out.push(item);
  }
  return out;
}

/** "A3 · Matte 250 g" → size label and material, the pair a product variant is identified by. */
export function splitVariantLabel(label: string): { size: string; material: string } {
  const parts = label.split(/\s*·\s*/);
  return { size: (parts[0] ?? "").trim(), material: parts.slice(1).join(" · ").trim() };
}

export const slugPart = (s: string, max = 32) =>
  s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, max) || "item";

/** "Order 1234" / "order-1234" / "1234" → "Order-1234": the base of every file name. */
export function safeReference(ref: string): string {
  // letters, digits, dot, dash, underscore only; no path pieces, no leading dots or dashes
  const cleaned = ref.trim().replace(/[^A-Za-z0-9._-]+/g, "-").replace(/\.{2,}/g, ".").replace(/^[.-]+|[.-]+$/g, "");
  if (!cleaned) return "Order";
  return /^\d+$/.test(cleaned) ? `Order-${cleaned}` : cleaned.slice(0, 40);
}

export interface SummaryRow {
  design: string;
  kind: "sticker" | "poster";
  sizeLabel: string;
  widthMm: number;
  heightMm: number;
  quantity: number;
  /** "A4 sheet 1 ×3, sheet 2 ×2" for stickers; the file name for posters. */
  placement: string;
  placed: number;
  problem?: string;
}

export interface OrderSummary {
  reference: string;
  createdAt: string;
  rows: SummaryRow[];
  sheets: Array<{ format: SheetFormatId; count: number }>;
  totalSheets: number;
  paperUnits: number;
  strategy: string;
  files: Array<{ name: string; pages: number; valid: boolean }>;
  /** Items that could not be processed automatically. */
  unprocessed: Array<{ design: string; reason: string }>;
}

/** Where each design ended up: "A4 #1 ×3, A4 #2 ×2". */
export function placementText(designId: string, sheets: PlannedSheet[]): { text: string; count: number } {
  const parts: string[] = [];
  let count = 0;
  for (const s of sheets) {
    const n = s.placements.filter((p) => p.designId === designId).length;
    if (!n) continue;
    count += n;
    parts.push(`${s.format.id} #${s.number} ×${n}`);
  }
  return { text: parts.join(", "), count };
}

export function summariseSheets(plan: SheetPlan): Array<{ format: SheetFormatId; count: number }> {
  const out: Array<{ format: SheetFormatId; count: number }> = [];
  for (const id of ["A4", "A3"] as const) {
    const count = plan.sheets.filter((s) => s.format.id === id).length;
    if (count) out.push({ format: id, count });
  }
  return out;
}

const csvCell = (v: string | number) => {
  const s = String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function summaryCsv(s: OrderSummary): string {
  const head = ["Design", "Type", "Size", "Width mm", "Height mm", "Quantity", "Placed", "Placement", "Problem"];
  const rows = s.rows.map((r) => [r.design, r.kind, r.sizeLabel, r.widthMm.toFixed(2), r.heightMm.toFixed(2), r.quantity, r.placed, r.placement, r.problem ?? ""]);
  return [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\r\n") + "\r\n";
}

/** A one-page (or more) plain PDF of the summary, in Courier so the columns line up without font files. */
export async function summaryPdf(s: OrderSummary): Promise<Uint8Array> {
  const pdf = new PdfBuilder();
  const catalog = pdf.reserve();
  const pagesRoot = pdf.reserve();
  const info = pdf.reserve();
  const font = pdf.add("<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>");
  const bold = pdf.add("<< /Type /Font /Subtype /Type1 /BaseFont /Courier-Bold /Encoding /WinAnsiEncoding >>");
  const clip = (t: string, n: number) => (t.length > n ? t.slice(0, n - 1) + "~" : t.padEnd(n));
  const lines: Array<{ text: string; bold?: boolean }> = [];
  lines.push({ text: `PRINT ORDER SUMMARY  ${s.reference}`, bold: true });
  lines.push({ text: `Prepared ${s.createdAt.slice(0, 10)}   Sheets: ${s.sheets.map((x) => `${x.count} x ${x.format}`).join(" + ") || "none"} (${s.totalSheets} total)   Layout: ${s.strategy}` });
  lines.push({ text: "" });
  lines.push({ text: `${clip("Design", 26)} ${clip("Type", 7)} ${clip("Size", 14)} ${clip("Qty", 4)} ${clip("Placed", 7)} Placement`, bold: true });
  for (const r of s.rows) lines.push({ text: `${clip(r.design, 26)} ${clip(r.kind, 7)} ${clip(`${formatSizeMm(r.widthMm, r.heightMm)}`, 14)} ${clip(String(r.quantity), 4)} ${clip(String(r.placed), 7)} ${r.placement}${r.problem ? `  !! ${r.problem}` : ""}` });
  lines.push({ text: "" });
  if (s.unprocessed.length) {
    lines.push({ text: "NOT PROCESSED AUTOMATICALLY", bold: true });
    for (const u of s.unprocessed) lines.push({ text: `- ${u.design}: ${u.reason}` });
    lines.push({ text: "" });
  }
  lines.push({ text: "FILES", bold: true });
  for (const f of s.files) lines.push({ text: `- ${f.name}  (${f.pages} page${f.pages === 1 ? "" : "s"})  ${f.valid ? "checked: OK" : "CHECK FAILED"}` });

  const perPage = 52;
  const pageRefs: number[] = [];
  for (let start = 0; start < lines.length; start += perPage) {
    let c = "BT\n11 TL\n40 800 Td\n";
    for (const l of lines.slice(start, start + perPage)) {
      c += `/${l.bold ? "F2" : "F1"} 8 Tf\n${pdfText(l.text.replace(/[^\x20-\x7e]/g, "?"))} Tj T*\n`;
    }
    c += "ET\n";
    const content = await pdf.addStream("", ascii(c));
    pageRefs.push(pdf.add(`<< /Type /Page /Parent ${pagesRoot} 0 R /MediaBox [0 0 595.276 841.89] /Resources << /Font << /F1 ${font} 0 R /F2 ${bold} 0 R >> >> /Contents ${content} 0 R >>`));
  }
  pdf.set(pagesRoot, `<< /Type /Pages /Kids [${pageRefs.map((r) => `${r} 0 R`).join(" ")}] /Count ${pageRefs.length} >>`);
  pdf.set(catalog, `<< /Type /Catalog /Pages ${pagesRoot} 0 R >>`);
  pdf.set(info, `<< /Title ${pdfText(`${s.reference} summary`)} /Producer (StreamSphere Print Studio) /CreationDate (${pdfDate(s.createdAt)}) >>`);
  return pdf.build(catalog, info);
}
