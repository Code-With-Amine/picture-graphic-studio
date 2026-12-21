import { describe, expect, it } from "vitest";
import { matchOrderLines, normaliseName, type MatchProduct } from "@/lib/print/order-match";
import { parseOrderMessage } from "@/lib/print/order";
import { buildOrderMessage } from "@/lib/whatsapp";

const v = (id: string, sizeLabel: string, material: string, widthMm: number | null = 60, heightMm: number | null = 60, isActive = true) => ({ id, sizeLabel, material, widthMm, heightMm, isActive });
const products: MatchProduct[] = [
  { id: "p-fox", name: "Fox & Friends", productType: "sticker", variants: [v("v-fox-6", "6 cm", "Vinyl"), v("v-fox-8", "8 cm", "Vinyl"), v("v-fox-8m", "8 cm", "Matte"), v("v-fox-old", "4 cm", "Vinyl", 40, 40, false)] },
  { id: "p-dusk", name: "Desert Dusk", productType: "poster", variants: [v("v-dusk-a3", "A3", "Matte 250 g", 297, 420), v("v-dusk-a4", "A4", "Matte 250 g", 210, 297)] },
  { id: "p-solo", name: "Solo", productType: "sticker", variants: [v("v-solo", "5 cm", "Vinyl")] },
  { id: "p-twin-1", name: "Twin", productType: "sticker", variants: [v("v-t1", "5 cm", "Vinyl")] },
  { id: "p-twin-2", name: "twin", productType: "poster", variants: [v("v-t2", "A4", "")] },
];

describe("matching an order message to the catalogue", () => {
  it("normalises case, accents, punctuation and ampersands", () => {
    expect(normaliseName("  Fóx  &  Friends! ")).toBe("fox and friends");
    expect(normaliseName("Desert-Dusk")).toBe("desert dusk");
  });

  it("matches the lines the shop itself builds, size and material included", () => {
    const text = buildOrderMessage({
      greeting: "Hi",
      storeName: "StreamSphere",
      lines: [
        { name: "Desert Dusk", variantLabel: "A3 · Matte 250 g", quantity: 2, unitPriceCents: 15000 },
        { name: "Fox & Friends", variantLabel: "8 cm · Vinyl", quantity: 12, unitPriceCents: 1500 },
      ],
      customer: { name: "N", phone: "1", city: "C", address: "A" },
    } as never);
    const m = matchOrderLines(parseOrderMessage(text), products);
    expect(m.map((x) => [x.productId, x.variantId, x.quantity, x.note])).toEqual([
      ["p-dusk", "v-dusk-a3", 2, null],
      ["p-fox", "v-fox-8", 12, null],
    ]);
  });

  it("accepts a size without its material when only one size has that name", () => {
    const [m] = matchOrderLines([{ index: 1, name: "fox friends".replace(" ", " & "), variantLabel: "6 cm", quantity: 3, personalised: false }], products);
    expect(m.variantId).toBe("v-fox-6");
  });

  it("never guesses between two sizes with the same name, nor between two products with the same name", () => {
    const [size] = matchOrderLines([{ index: 1, name: "Fox & Friends", variantLabel: "8 cm", quantity: 1, personalised: false }], products);
    expect(size.productId).toBe("p-fox");
    expect(size.variantId).toBeNull();
    expect(size.note).toMatch(/Several sizes match/);
    const [twin] = matchOrderLines([{ index: 1, name: "TWIN", variantLabel: "", quantity: 1, personalised: false }], products);
    expect(twin.productId).toBeNull();
    expect(twin.note).toMatch(/More than one product/);
  });

  it("ignores sizes that are switched off and says so", () => {
    const [m] = matchOrderLines([{ index: 1, name: "Fox & Friends", variantLabel: "4 cm · Vinyl", quantity: 1, personalised: false }], products);
    expect(m.variantId).toBeNull();
    expect(m.note).toMatch(/not one of this product's active sizes/);
  });

  it("takes the only active size when the message names none, and asks when there are several", () => {
    const [solo] = matchOrderLines([{ index: 1, name: "Solo", variantLabel: "", quantity: 4, personalised: false }], products);
    expect(solo.variantId).toBe("v-solo");
    const [fox] = matchOrderLines([{ index: 1, name: "Fox & Friends", variantLabel: "", quantity: 4, personalised: false }], products);
    expect(fox.variantId).toBeNull();
    expect(fox.note).toMatch(/names no size/);
  });

  it("hands back unknown products and personalised requests for the administrator to resolve", () => {
    const [unknown, custom] = matchOrderLines(
      [
        { index: 1, name: "Nobody Heard Of It", variantLabel: "A4", quantity: 1, personalised: false },
        { index: 2, name: "Fox & Friends", variantLabel: "6 cm · Vinyl", quantity: 2, personalised: true },
      ],
      products,
    );
    expect(unknown.productId).toBeNull();
    expect(unknown.note).toMatch(/No product is called/);
    expect(custom.productId).toBe("p-fox");
    expect(custom.note).toMatch(/personalised/i);
  });

  it("keeps quantities inside what a job accepts", () => {
    const [a, b] = matchOrderLines(
      [
        { index: 1, name: "Solo", variantLabel: "", quantity: 0, personalised: false },
        { index: 2, name: "Solo", variantLabel: "", quantity: 99999, personalised: false },
      ],
      products,
    );
    expect([a.quantity, b.quantity]).toEqual([1, 10000]);
  });
});
