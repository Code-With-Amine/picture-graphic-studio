import { describe, expect, it } from "vitest";
import { cartCount, cartReducer, cartSubtotalCents, clampQuantity, productLineKey } from "./reducer";
import { reconcileCart, type LiveVariant } from "./reconcile";
import { parseStoredCart } from "./store";
import { MAX_LINES, MAX_QUANTITY, type CartLine, type NewCartLine } from "./types";

const poster = (variantId: string, extra: Partial<NewCartLine> = {}): NewCartLine => ({
  productId: "p1",
  slug: "desert-dusk",
  name: "Desert Dusk",
  variantId,
  sizeLabel: "A3",
  material: "Matte",
  unitPriceCents: 15000,
  imageUrl: null,
  ...extra,
});

describe("cartReducer", () => {
  it("adds a product line and merges repeats of the same variant", () => {
    let lines = cartReducer([], { type: "add", line: poster("v1") });
    lines = cartReducer(lines, { type: "add", line: poster("v1", { quantity: 2 }) });
    expect(lines).toHaveLength(1);
    expect(lines[0].quantity).toBe(3);
    expect(lines[0].key).toBe(productLineKey("v1"));
  });

  it("keeps different variants as separate lines", () => {
    let lines = cartReducer([], { type: "add", line: poster("v1") });
    lines = cartReducer(lines, { type: "add", line: poster("v2", { sizeLabel: "A2", unitPriceCents: 24000 }) });
    expect(lines).toHaveLength(2);
    expect(cartSubtotalCents(lines)).toBe(39000);
    expect(cartCount(lines)).toBe(2);
  });

  it("changes quantity within 1..MAX and removes lines", () => {
    let lines = cartReducer([], { type: "add", line: poster("v1") });
    const key = lines[0].key;
    lines = cartReducer(lines, { type: "setQuantity", key, quantity: 500 });
    expect(lines[0].quantity).toBe(MAX_QUANTITY);
    lines = cartReducer(lines, { type: "setQuantity", key, quantity: 0 });
    expect(lines[0].quantity).toBe(1);
    lines = cartReducer(lines, { type: "remove", key });
    expect(lines).toEqual([]);
  });

  it("clamps garbage quantities", () => {
    expect(clampQuantity(Number.NaN)).toBe(1);
    expect(clampQuantity(2.9)).toBe(2);
    expect(clampQuantity(-4)).toBe(1);
  });

  it("changes variant in place and merges into an existing line", () => {
    let lines = cartReducer([], { type: "add", line: poster("v1", { quantity: 2 }) });
    lines = cartReducer(lines, { type: "add", line: poster("v2", { sizeLabel: "A2", unitPriceCents: 24000 }) });
    lines = cartReducer(lines, {
      type: "changeVariant",
      key: productLineKey("v1"),
      variant: { variantId: "v3", sizeLabel: "A1", material: "Matte", unitPriceCents: 40000 },
    });
    expect(lines.map((l) => l.variantId).sort()).toEqual(["v2", "v3"]);
    expect(lines.find((l) => l.variantId === "v3")?.quantity).toBe(2);

    lines = cartReducer(lines, {
      type: "changeVariant",
      key: productLineKey("v3"),
      variant: { variantId: "v2", sizeLabel: "A2", material: "Matte", unitPriceCents: 24000 },
    });
    expect(lines).toHaveLength(1);
    expect(lines[0].quantity).toBe(3);
  });

  it("keeps a shared room picture on the line, replaces it when a newer one arrives and lets the customer drop it", () => {
    let lines = cartReducer([], { type: "add", line: poster("v1", { previewUrl: "https://files.test/a.jpg" }) });
    expect(lines[0].previewUrl).toBe("https://files.test/a.jpg");
    // adding the same poster again without a picture must not lose the earlier one
    lines = cartReducer(lines, { type: "add", line: poster("v1") });
    expect(lines[0].quantity).toBe(2);
    expect(lines[0].previewUrl).toBe("https://files.test/a.jpg");
    // …and a newer picture wins
    lines = cartReducer(lines, { type: "add", line: poster("v1", { previewUrl: "https://files.test/b.jpg" }) });
    expect(lines[0].previewUrl).toBe("https://files.test/b.jpg");
    lines = cartReducer(lines, { type: "setPreview", key: productLineKey("v1"), url: null });
    expect(lines[0].previewUrl).toBeNull();
  });

  it("keeps the picture when two lines merge after a size change", () => {
    let lines = cartReducer([], { type: "add", line: poster("v1", { previewUrl: "https://files.test/a.jpg" }) });
    lines = cartReducer(lines, { type: "add", line: poster("v2", { sizeLabel: "A2", unitPriceCents: 24000 }) });
    lines = cartReducer(lines, {
      type: "changeVariant",
      key: productLineKey("v1"),
      variant: { variantId: "v2", sizeLabel: "A2", material: "Matte", unitPriceCents: 24000 },
    });
    expect(lines).toHaveLength(1);
    expect(lines[0].previewUrl).toBe("https://files.test/a.jpg");
  });

  it("never merges personalised requests and enforces the line limit", () => {
    const custom = (n: number): NewCartLine => ({
      ...poster("tpl"),
      priceOnRequest: true,
      unitPriceCents: 0,
      custom: { type: "poster", note: `n${n}`, artworkUrl: null },
    });
    let lines: CartLine[] = [];
    lines = cartReducer(lines, { type: "add", line: custom(1), newKey: "c:a" });
    lines = cartReducer(lines, { type: "add", line: custom(1), newKey: "c:b" });
    expect(lines).toHaveLength(2);
    expect(cartSubtotalCents(lines)).toBe(0);

    let many: CartLine[] = [];
    for (let i = 0; i < MAX_LINES + 5; i++) many = cartReducer(many, { type: "add", line: poster(`v${i}`) });
    expect(many).toHaveLength(MAX_LINES);
  });
});

describe("reconcileCart", () => {
  const line = (variantId: string, price: number): CartLine => ({
    ...poster(variantId, { unitPriceCents: price }),
    key: productLineKey(variantId),
    quantity: 1,
    priceOnRequest: false,
  });
  const live = (...vs: LiveVariant[]) => new Map(vs.map((v) => [v.id, v]));

  it("reports a clean cart when nothing changed", () => {
    const r = reconcileCart([line("v1", 15000)], live({ id: "v1", productId: "p1", sizeLabel: "A3", material: "Matte", priceCents: 15000 }));
    expect(r.clean).toBe(true);
  });

  it("detects price changes and adopts the live price", () => {
    const r = reconcileCart([line("v1", 15000)], live({ id: "v1", productId: "p1", sizeLabel: "A3", material: "Matte", priceCents: 17000 }));
    expect(r.clean).toBe(false);
    expect(r.priceChanges).toEqual([{ key: "v:v1", name: "Desert Dusk", oldCents: 15000, newCents: 17000 }]);
    expect(r.lines[0].unitPriceCents).toBe(17000);
  });

  it("flags variants that are no longer sold", () => {
    const r = reconcileCart([line("v1", 15000), line("v2", 100)], live({ id: "v1", productId: "p1", sizeLabel: "A3", material: "Matte", priceCents: 15000 }));
    expect(r.unavailable.map((l) => l.variantId)).toEqual(["v2"]);
    expect(r.lines).toHaveLength(1);
  });

  it("treats a variant that now belongs to a different product as unavailable", () => {
    const r = reconcileCart([line("v1", 15000)], live({ id: "v1", productId: "OTHER", sizeLabel: "A3", material: "Matte", priceCents: 15000 }));
    expect(r.unavailable).toHaveLength(1);
  });
});

describe("parseStoredCart (localStorage is untrusted)", () => {
  const good = { ...poster("v1"), key: "v:v1", quantity: 2, priceOnRequest: false };

  it("restores valid lines", () => {
    expect(parseStoredCart(JSON.stringify([good]))).toHaveLength(1);
  });
  it("drops malformed entries but keeps the valid ones", () => {
    const parsed = parseStoredCart(JSON.stringify([good, { nope: true }, { ...good, quantity: 9999 }, "x"]));
    expect(parsed).toHaveLength(1);
  });
  it("survives garbage", () => {
    expect(parseStoredCart("{not json")).toEqual([]);
    expect(parseStoredCart(JSON.stringify({ a: 1 }))).toEqual([]);
    expect(parseStoredCart(null)).toEqual([]);
  });
  it("rejects negative or fractional prices", () => {
    expect(parseStoredCart(JSON.stringify([{ ...good, unitPriceCents: -1 }]))).toEqual([]);
    expect(parseStoredCart(JSON.stringify([{ ...good, unitPriceCents: 10.5 }]))).toEqual([]);
  });
  it("only accepts http(s) room-picture links, since they are rendered as links", () => {
    expect(parseStoredCart(JSON.stringify([{ ...good, previewUrl: "https://files.test/a.jpg" }]))[0].previewUrl).toBe("https://files.test/a.jpg");
    expect(parseStoredCart(JSON.stringify([{ ...good, previewUrl: null }]))).toHaveLength(1);
    expect(parseStoredCart(JSON.stringify([{ ...good, previewUrl: "javascript:alert(1)" }]))).toEqual([]);
    expect(parseStoredCart(JSON.stringify([{ ...good, previewUrl: "data:text/html,<b>x</b>" }]))).toEqual([]);
  });
  it("only accepts http(s) artwork links on personalised lines", () => {
    const custom = (artworkUrl: string | null) => ({ ...good, custom: { type: "poster", note: "hi", artworkUrl } });
    expect(parseStoredCart(JSON.stringify([custom("https://files.test/a.png")]))).toHaveLength(1);
    expect(parseStoredCart(JSON.stringify([custom(null)]))).toHaveLength(1);
    expect(parseStoredCart(JSON.stringify([custom("javascript:alert(1)")]))).toEqual([]);
  });
});
