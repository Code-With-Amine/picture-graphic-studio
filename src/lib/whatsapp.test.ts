import { describe, expect, it } from "vitest";
import {
  buildOrderLink,
  buildOrderMessage,
  buildWhatsAppUrl,
  cleanText,
  formatWhatsappNumber,
  isValidWhatsappNumber,
  lineTotalCents,
  normalizeWhatsappNumber,
  orderTotalCents,
  type OrderMessageInput,
} from "./whatsapp";

const base: OrderMessageInput = {
  storeName: "StreamSphere",
  greeting: "Hello!",
  lines: [
    { name: "Desert Dusk", variantLabel: "A3 · Matte 250 g", quantity: 2, unitPriceCents: 15000, url: "https://shop.test/products/desert-dusk" },
    { name: "Palm Sticker", variantLabel: "8 cm · Vinyl", quantity: 3, unitPriceCents: 2550 },
  ],
  customer: { name: "Sara Benali", phone: "+212 600 000 000", city: "Casablanca", address: "12 Rue des Arts", notes: "Call before delivery" },
};

describe("WhatsApp number handling", () => {
  it.each([
    ["+212 6 12-34-56-78", "212612345678"],
    ["00212612345678", "212612345678"],
    ["212612345678", "212612345678"],
    ["+1 (415) 555-0100", "14155550100"],
  ])("normalises %s", (input, expected) => {
    expect(normalizeWhatsappNumber(input)).toBe(expected);
  });
  it.each(["0612345678", "", "abc", "+12", "+0123456789", "1234567890123456"])("rejects %j", (input) => {
    expect(normalizeWhatsappNumber(input)).toBeNull();
  });
  it("validates stored numbers", () => {
    expect(isValidWhatsappNumber("212612345678")).toBe(true);
    expect(isValidWhatsappNumber("+212612345678")).toBe(false);
  });
  it("formats for display", () => {
    expect(formatWhatsappNumber("212612345678")).toBe("+212 612 345 678");
  });
});

describe("order totals", () => {
  it("multiplies quantity by unit price in centimes", () => {
    expect(lineTotalCents({ quantity: 3, unitPriceCents: 2550 })).toBe(7650);
    expect(orderTotalCents(base.lines)).toBe(2 * 15000 + 3 * 2550);
  });
  it("excludes price-on-request lines", () => {
    const lines = [...base.lines, { name: "Custom", variantLabel: "", quantity: 1, unitPriceCents: 0, priceOnRequest: true }];
    expect(orderTotalCents(lines)).toBe(2 * 15000 + 3 * 2550);
  });
});

describe("buildOrderMessage", () => {
  const message = buildOrderMessage(base);

  it("lists every product with size/material, quantity, unit and line price", () => {
    expect(message).toContain("1. *Desert Dusk* — A3 · Matte 250 g");
    expect(message).toContain("2 × 150 MAD = 300 MAD");
    expect(message).toContain("2. *Palm Sticker* — 8 cm · Vinyl");
    expect(message).toContain("3 × 25.50 MAD = 76.50 MAD");
  });
  it("states the total and all delivery details", () => {
    expect(message).toContain("*Items total: 376.50 MAD*");
    expect(message).toContain("Name: Sara Benali");
    expect(message).toContain("Phone: +212 600 000 000");
    expect(message).toContain("City: Casablanca");
    expect(message).toContain("Address: 12 Rue des Arts");
    expect(message).toContain("Notes: Call before delivery");
  });
  it("includes product links, and never claims the order was received", () => {
    expect(message).toContain("https://shop.test/products/desert-dusk");
    expect(message.toLowerCase()).not.toContain("received");
    expect(message.toLowerCase()).not.toContain("confirmed your order");
  });
  it("omits the notes line when there are none", () => {
    const m = buildOrderMessage({ ...base, customer: { ...base.customer, notes: "" } });
    expect(m).not.toContain("Notes:");
  });
  it("describes personalised requests and links the customer's artwork", () => {
    const m = buildOrderMessage({
      ...base,
      lines: [
        {
          name: "Custom poster",
          variantLabel: "A3",
          quantity: 1,
          unitPriceCents: 0,
          priceOnRequest: true,
          personalised: { kind: "poster", note: "Make it blue", artworkUrl: "https://files.test/a.png" },
        },
      ],
    });
    expect(m).toContain("price to be confirmed");
    expect(m).toContain("Personalised poster request");
    expect(m).toContain("Note: Make it blue");
    expect(m).toContain("My artwork: https://files.test/a.png");
    expect(m).toContain("(priced items only)");
  });
  it("lists a shared room picture once, even when several lines carry it", () => {
    const link = "https://files.test/room.jpg";
    const m = buildOrderMessage({
      ...base,
      lines: base.lines.map((l) => ({ ...l, previewUrl: link })),
    });
    expect(m).toContain("*My room preview (how it would look in my space):*");
    expect(m.split(link).length - 1).toBe(1);
    // …and stays in compact mode, where it is the owner's only view of the idea.
    expect(buildOrderMessage({ ...base, lines: base.lines.map((l) => ({ ...l, previewUrl: link })) }, { compact: true })).toContain(link);
  });
  it("lists different room pictures separately and says nothing when there are none", () => {
    const m = buildOrderMessage({
      ...base,
      lines: [
        { ...base.lines[0], previewUrl: "https://files.test/a.jpg" },
        { ...base.lines[1], previewUrl: "https://files.test/b.jpg" },
      ],
    });
    expect(m).toContain("*My room previews (how they would look in my space):*");
    expect(m).toContain("https://files.test/a.jpg");
    expect(m).toContain("https://files.test/b.jpg");
    expect(buildOrderMessage(base)).not.toContain("room preview");
  });
  it("compact mode drops product links", () => {
    expect(buildOrderMessage(base, { compact: true })).not.toContain("https://shop.test");
  });
  it("neutralises control characters typed by customers", () => {
    expect(cleanText("a\u0000b\u0007c   d")).toBe("a b c d");
  });
});

describe("buildOrderLink", () => {
  it("encodes the message into a wa.me URL", () => {
    const { url, compact } = buildOrderLink("212612345678", base);
    expect(compact).toBe(false);
    expect(url.startsWith("https://wa.me/212612345678?text=")).toBe(true);
    const text = decodeURIComponent(url.split("?text=")[1]);
    expect(text).toBe(buildOrderMessage(base));
  });
  it("falls back to compact wording for very large carts", () => {
    const lines = Array.from({ length: 30 }, (_, i) => ({
      name: `Product number ${i} with a fairly long display name`,
      variantLabel: "A3 · Matte 250 g paper stock",
      quantity: 1,
      unitPriceCents: 10000 + i,
      url: `https://shop.test/products/product-number-${i}-with-a-fairly-long-slug-for-testing`,
    }));
    const { url, compact } = buildOrderLink("212612345678", { ...base, lines });
    expect(compact).toBe(true);
    expect(decodeURIComponent(url)).not.toContain("https://shop.test/products");
  });
  it("buildWhatsAppUrl percent-encodes reserved characters", () => {
    expect(buildWhatsAppUrl("212600000000", "a b&c=d")).toBe("https://wa.me/212600000000?text=a%20b%26c%3Dd");
  });
});
