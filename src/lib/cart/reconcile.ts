import type { CartLine } from "./types";

/** What the live catalogue currently says about a variant (visible to visitors only if active + published). */
export interface LiveVariant {
  id: string;
  productId: string;
  sizeLabel: string;
  material: string;
  priceCents: number;
}

export interface PriceChange {
  key: string;
  name: string;
  oldCents: number;
  newCents: number;
}

export interface Reconciliation {
  /** Cart lines updated to the live prices, minus anything no longer available. */
  lines: CartLine[];
  priceChanges: PriceChange[];
  /** Lines whose variant is gone, inactive or unpublished. */
  unavailable: CartLine[];
  /** True when the cart already matched the live catalogue. */
  clean: boolean;
}

/**
 * Compares the cart (a browser-side snapshot) with the live catalogue. Used
 * right before ordering so the WhatsApp message never carries a stale price.
 * Personalised lines are not checked against a variant unless they reference one.
 */
export function reconcileCart(lines: CartLine[], live: ReadonlyMap<string, LiveVariant>): Reconciliation {
  const next: CartLine[] = [];
  const priceChanges: PriceChange[] = [];
  const unavailable: CartLine[] = [];

  for (const line of lines) {
    if (line.priceOnRequest) {
      next.push(line);
      continue;
    }
    const match = live.get(line.variantId);
    if (!match || match.productId !== line.productId) {
      unavailable.push(line);
      continue;
    }
    if (match.priceCents !== line.unitPriceCents) {
      priceChanges.push({ key: line.key, name: line.name, oldCents: line.unitPriceCents, newCents: match.priceCents });
    }
    next.push({
      ...line,
      unitPriceCents: match.priceCents,
      sizeLabel: match.sizeLabel,
      material: match.material,
    });
  }

  return {
    lines: next,
    priceChanges,
    unavailable,
    clean: priceChanges.length === 0 && unavailable.length === 0,
  };
}
