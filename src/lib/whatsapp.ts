/**
 * WhatsApp ordering helpers (pure, no network).
 *
 * The shop never "receives" an order by itself. We only build a prepared
 * message and a wa.me link; the customer must press Send inside WhatsApp, and
 * the owner confirms the order in the chat.
 */
import { formatMAD } from "@/lib/money";

/** wa.me wants digits only, in international format, without "+" or leading zeros. */
const WHATSAPP_DIGITS = /^[1-9][0-9]{7,14}$/;

export function isValidWhatsappNumber(value: string): boolean {
  return WHATSAPP_DIGITS.test(value);
}

/**
 * Turns what a person types ("+212 6 12-34-56-78", "00212612345678") into the
 * digits-only form wa.me expects. Returns null when it cannot be a valid
 * international number. National formats such as "0612345678" are rejected on
 * purpose: without a country code the link would point at the wrong person.
 */
export function normalizeWhatsappNumber(input: string): string | null {
  let digits = input.trim().replace(/[\s().-]/g, "");
  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  return isValidWhatsappNumber(digits) ? digits : null;
}

/** Display form of a stored number, e.g. 212612345678 -> "+212 612 345 678". */
export function formatWhatsappNumber(digits: string): string {
  return `+${digits.replace(/(\d{3})(?=\d)/g, "$1 ").trim()}`;
}

export interface OrderLine {
  name: string;
  /** e.g. "A3 · Matte 250 g" */
  variantLabel: string;
  quantity: number;
  unitPriceCents: number;
  /** No price exists yet; the owner will quote one in the chat. */
  priceOnRequest?: boolean;
  /** Absolute product page URL (omitted in compact mode). */
  url?: string;
  /** Personalised print requests carry the customer's own artwork. */
  personalised?: { kind: string; note?: string; artworkUrl?: string };
  /** A picture of this item in the customer's room, if they chose to share one. */
  previewUrl?: string;
}

export interface CustomerDetails {
  name: string;
  phone: string;
  city: string;
  address: string;
  notes?: string;
}

export interface OrderMessageInput {
  storeName: string;
  greeting?: string;
  lines: OrderLine[];
  customer: CustomerDetails;
}

type Priced = Pick<OrderLine, "quantity" | "unitPriceCents" | "priceOnRequest">;

/** Price-on-request lines contribute nothing to the total; they are quoted in the chat. */
export const lineTotalCents = (line: Priced) => (line.priceOnRequest ? 0 : line.quantity * line.unitPriceCents);

export const orderTotalCents = (lines: Priced[]) => lines.reduce((sum, line) => sum + lineTotalCents(line), 0);

/** Collapses whitespace and strips control characters from customer-typed text. */
export function cleanText(value: string | undefined, maxLength = 300): string {
  return (value ?? "")
    .replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .slice(0, maxLength);
}

/**
 * Builds the human-readable order message. `compact` drops product links and
 * trims notes so that very large carts still fit in a wa.me URL.
 */
export function buildOrderMessage(input: OrderMessageInput, options: { compact?: boolean } = {}): string {
  const { compact = false } = options;
  const out: string[] = [];

  out.push(cleanText(input.greeting, 200) || "Hello! I would like to place an order.");
  out.push(`From the ${cleanText(input.storeName, 60) || "StreamSphere"} website:`);
  out.push("");

  input.lines.forEach((line, index) => {
    const name = cleanText(line.name, 120);
    const variant = cleanText(line.variantLabel, 120);
    out.push(`${index + 1}. *${name}*${variant ? ` — ${variant}` : ""}`);
    out.push(
      line.priceOnRequest
        ? `   ${line.quantity} × price to be confirmed`
        : `   ${line.quantity} × ${formatMAD(line.unitPriceCents)} = ${formatMAD(lineTotalCents(line))}`,
    );
    if (line.personalised) {
      out.push(`   Personalised ${cleanText(line.personalised.kind, 20)} request`);
      const note = cleanText(line.personalised.note, compact ? 120 : 300);
      if (note) out.push(`   Note: ${note}`);
      if (line.personalised.artworkUrl) out.push(`   My artwork: ${line.personalised.artworkUrl}`);
      else out.push("   (I will send my artwork in this chat)");
    } else if (!compact && line.url) {
      out.push(`   ${line.url}`);
    }
  });

  // The same room picture is usually attached to several lines; list each link once.
  const previews = [...new Set(input.lines.flatMap((l) => (l.previewUrl ? [l.previewUrl] : [])))];
  if (previews.length > 0) {
    out.push("");
    out.push(previews.length === 1 ? "*My room preview (how it would look in my space):*" : "*My room previews (how they would look in my space):*");
    previews.forEach((url) => out.push(url));
  }

  out.push("");
  const hasQuote = input.lines.some((l) => l.priceOnRequest);
  out.push(
    `*Items total: ${formatMAD(orderTotalCents(input.lines))}*${hasQuote ? " (priced items only)" : ""}`,
  );
  out.push("");
  out.push("*Delivery details*");
  out.push(`Name: ${cleanText(input.customer.name, 80)}`);
  out.push(`Phone: ${cleanText(input.customer.phone, 30)}`);
  out.push(`City: ${cleanText(input.customer.city, 80)}`);
  out.push(`Address: ${cleanText(input.customer.address, 200)}`);
  const notes = cleanText(input.customer.notes, compact ? 120 : 300);
  if (notes) out.push(`Notes: ${notes}`);

  return out.join("\n");
}

/** Browsers and WhatsApp handle long links, but we stay well under common limits. */
export const MAX_WHATSAPP_URL_LENGTH = 6000;

export function buildWhatsAppUrl(number: string, message: string): string {
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

/** Builds the final link, switching to compact wording if the full one is too long. */
export function buildOrderLink(number: string, input: OrderMessageInput): { url: string; compact: boolean } {
  const full = buildWhatsAppUrl(number, buildOrderMessage(input));
  if (full.length <= MAX_WHATSAPP_URL_LENGTH) return { url: full, compact: false };
  return { url: buildWhatsAppUrl(number, buildOrderMessage(input, { compact: true })), compact: true };
}
