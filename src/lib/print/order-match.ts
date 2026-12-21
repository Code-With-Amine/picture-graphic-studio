/**
 * Matches the lines of a customer's order message to catalogue products and sizes. The message is typed by a
 * shop (the cart builds it) and edited by customers in WhatsApp, so matching is forgiving about case, accents,
 * spacing and punctuation but never guesses between two products or two sizes: an ambiguous or unknown line is
 * handed back unmatched, for the administrator to pick.
 */
import { splitVariantLabel, type ParsedOrderLine } from "./order";

export interface MatchProduct {
  id: string;
  name: string;
  productType: "poster" | "sticker";
  variants: Array<{ id: string; sizeLabel: string; material: string; widthMm: number | null; heightMm: number | null; isActive: boolean }>;
}

export interface MatchedLine {
  /** The line as the message had it. */
  source: ParsedOrderLine;
  productId: string | null;
  variantId: string | null;
  quantity: number;
  /** What the administrator should look at, in plain words. */
  note: string | null;
}

/** "  Návy  Sticker! " → "navy sticker" */
export function normaliseName(s: string): string {
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function matchOrderLines(parsed: ParsedOrderLine[], products: MatchProduct[]): MatchedLine[] {
  return parsed.map((source) => {
    const out: MatchedLine = { source, productId: null, variantId: null, quantity: Math.max(1, Math.min(10000, source.quantity)), note: null };
    if (source.personalised) out.note = "A personalised request: the customer's own artwork, not a catalogue design. Add it by hand once the artwork has been prepared.";
    const wanted = normaliseName(source.name);
    const same = products.filter((p) => normaliseName(p.name) === wanted);
    if (same.length === 0) {
      out.note = [out.note, `No product is called “${source.name}”.`].filter(Boolean).join(" ");
      return out;
    }
    if (same.length > 1) {
      out.note = [out.note, `More than one product is called “${source.name}”: pick the right one.`].filter(Boolean).join(" ");
      return out;
    }
    const product = same[0];
    out.productId = product.id;

    const active = product.variants.filter((v) => v.isActive);
    if (!source.variantLabel) {
      if (active.length === 1) out.variantId = active[0].id;
      else out.note = [out.note, "The message names no size: pick one."].filter(Boolean).join(" ");
      return out;
    }
    const { size, material } = splitVariantLabel(source.variantLabel);
    const wantSize = normaliseName(size);
    const wantMaterial = normaliseName(material);
    // Exact size and material first; a size alone is enough when it is unique among the active sizes.
    const exact = active.filter((v) => normaliseName(v.sizeLabel) === wantSize && normaliseName(v.material) === wantMaterial);
    if (exact.length === 1) {
      out.variantId = exact[0].id;
      return out;
    }
    const bySize = active.filter((v) => normaliseName(v.sizeLabel) === wantSize);
    if (bySize.length === 1) {
      out.variantId = bySize[0].id;
      return out;
    }
    const some = (exact.length > 1 ? exact : bySize).length > 1;
    out.note = [out.note, some ? `Several sizes match “${source.variantLabel}”: pick one.` : `“${source.variantLabel}” is not one of this product's active sizes: pick one.`].filter(Boolean).join(" ");
    return out;
  });
}
