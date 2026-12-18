import { MAX_LINES, MAX_QUANTITY, type CartLine, type NewCartLine } from "./types";

export type CartAction =
  | { type: "add"; line: NewCartLine; newKey?: string }
  | { type: "setQuantity"; key: string; quantity: number }
  | { type: "remove"; key: string }
  | {
      type: "changeVariant";
      key: string;
      variant: Pick<CartLine, "variantId" | "sizeLabel" | "material" | "unitPriceCents">;
    }
  | { type: "setPreview"; key: string; url: string | null }
  | { type: "replaceAll"; lines: CartLine[] }
  | { type: "clear" };

export const clampQuantity = (n: number): number =>
  Math.min(MAX_QUANTITY, Math.max(1, Number.isFinite(n) ? Math.floor(n) : 1));

/** Product lines are keyed by variant (so repeats merge); personalised lines never merge. */
export const productLineKey = (variantId: string) => `v:${variantId}`;

/**
 * Pure cart reducer. The cart lives only in the visitor's browser: customers
 * never need an account, and nothing here talks to a server.
 */
export function cartReducer(lines: CartLine[], action: CartAction): CartLine[] {
  switch (action.type) {
    case "add": {
      const { line } = action;
      const quantity = clampQuantity(line.quantity ?? 1);
      if (!line.custom) {
        const key = productLineKey(line.variantId);
        const existing = lines.find((l) => l.key === key);
        if (existing) {
          return lines.map((l) =>
            l.key === key ? { ...l, quantity: clampQuantity(l.quantity + quantity), previewUrl: line.previewUrl ?? l.previewUrl } : l,
          );
        }
        if (lines.length >= MAX_LINES) return lines;
        return [...lines, { ...line, key, quantity, priceOnRequest: line.priceOnRequest ?? false }];
      }
      if (lines.length >= MAX_LINES) return lines;
      const key = action.newKey ?? `c:${line.variantId}:${lines.length}:${line.custom.note.length}`;
      return [...lines, { ...line, key, quantity, priceOnRequest: line.priceOnRequest ?? false }];
    }
    case "setQuantity":
      return lines.map((l) => (l.key === action.key ? { ...l, quantity: clampQuantity(action.quantity) } : l));
    case "remove":
      return lines.filter((l) => l.key !== action.key);
    case "setPreview":
      return lines.map((l) => (l.key === action.key ? { ...l, previewUrl: action.url } : l));
    case "changeVariant": {
      const target = lines.find((l) => l.key === action.key);
      if (!target || target.custom) return lines;
      const nextKey = productLineKey(action.variant.variantId);
      const clash = lines.find((l) => l.key === nextKey && l.key !== action.key);
      if (clash) {
        // Switching to a variant that is already in the cart merges the two lines.
        return lines
          .filter((l) => l.key !== action.key)
          .map((l) =>
            l.key === nextKey ? { ...l, quantity: clampQuantity(l.quantity + target.quantity), previewUrl: l.previewUrl ?? target.previewUrl } : l,
          );
      }
      return lines.map((l) => (l.key === action.key ? { ...l, ...action.variant, key: nextKey } : l));
    }
    case "replaceAll":
      return action.lines.slice(0, MAX_LINES).map((l) => ({ ...l, quantity: clampQuantity(l.quantity) }));
    case "clear":
      return [];
  }
}

export const cartCount = (lines: CartLine[]) => lines.reduce((n, l) => n + l.quantity, 0);

/** Sum of priced lines. Price-on-request lines are excluded and surfaced separately. */
export const cartSubtotalCents = (lines: CartLine[]) =>
  lines.reduce((sum, l) => (l.priceOnRequest ? sum : sum + l.unitPriceCents * l.quantity), 0);

export const hasPriceOnRequest = (lines: CartLine[]) => lines.some((l) => l.priceOnRequest);
