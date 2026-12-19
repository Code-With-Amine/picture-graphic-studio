import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { validateExport } from "@/lib/export/validate";

/** A minimal but well-formed one-page PDF whose page content is `content` (Flate-compressed, as jsPDF writes it). */
function pdf(content: string, mediaBox = "0 0 595.28 841.89", extra = ""): Blob {
  const body = deflateSync(Buffer.from(content, "latin1"));
  const parts: (string | Buffer)[] = [
    "%PDF-1.3\n",
    "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
    "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
    `3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [${mediaBox}] /Contents 4 0 R ${extra}>>\nendobj\n`,
    `4 0 obj\n<< /Length ${body.length} /Filter /FlateDecode >>\nstream\n`,
    body,
    "\nendstream\nendobj\n",
    "trailer\n<< /Root 1 0 R /Size 5 >>\n%%EOF\n",
  ];
  return new Blob([Buffer.concat(parts.map((x) => (typeof x === "string" ? Buffer.from(x, "latin1") : x)))]);
}

const PATHS = "0.2 w q 1 0 0 -1 0 841.89 cm 0 0 0 rg 10 10 m 200 10 l 200 200 l h f\n0.5 0.1 0.1 rg 300 300 m 350 300 400 350 400 400 c h f*\n0.2 0.2 0.9 RG 5 5 m 90 90 l S\nQ\n";

describe("validateExport: PDF", () => {
  it("recognises vector artwork in a compressed content stream and checks the page size", async () => {
    const v = await validateExport(pdf(PATHS), { format: "pdf", physical: { widthMm: 210, heightMm: 297 } });
    const labels = Object.fromEntries(v.checks.map((c) => [c.label, c]));
    expect(v.ok, JSON.stringify(v.checks)).toBe(true);
    expect(labels["PDF signature"].ok).toBe(true);
    expect(labels["Complete file"].ok).toBe(true);
    expect(labels["Page size"].ok).toBe(true);
    expect(labels["Vector artwork"], "the content stream must really be inspected").toBeDefined();
    expect(labels["Vector artwork"].ok).toBe(true);
  });

  it("flags a page of the wrong size", async () => {
    const v = await validateExport(pdf(PATHS), { format: "pdf", physical: { widthMm: 297, heightMm: 420 } });
    expect(v.ok).toBe(false);
    expect(v.checks.find((c) => c.label === "Page size")?.ok).toBe(false);
  });

  it("flags a PDF that only holds a picture", async () => {
    const v = await validateExport(pdf("q 595 0 0 842 0 0 cm /I1 Do Q\n", "0 0 595.28 841.89", "/Resources << /XObject << /I1 5 0 R >> >> /Subtype /Image "), { format: "pdf" });
    expect(v.ok).toBe(false);
    expect(v.checks.find((c) => c.label === "Vector artwork")?.ok).toBe(false);
  });

  it("flags a truncated file", async () => {
    const whole = new Uint8Array(await pdf(PATHS).arrayBuffer());
    const v = await validateExport(new Blob([whole.subarray(0, whole.length - 80)]), { format: "pdf" });
    expect(v.ok).toBe(false);
    expect(v.checks.find((c) => c.label === "Complete file")?.ok).toBe(false);
  });
});
