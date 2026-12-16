/**
 * Money helpers. All prices are stored and computed as integer centimes of MAD
 * (1 MAD = 100 centimes) so there is never floating-point drift in a cart total.
 */

export const CURRENCY = "MAD";

const wholeFormat = new Intl.NumberFormat("en-US", { minimumFractionDigits: 0, maximumFractionDigits: 0 });
const fractionFormat = new Intl.NumberFormat("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** 12000 -> "120 MAD", 12050 -> "120.50 MAD". */
export function formatMAD(cents: number): string {
  const safe = Number.isFinite(cents) ? Math.round(cents) : 0;
  const hasCentimes = Math.abs(safe) % 100 !== 0;
  const value = safe / 100;
  return `${(hasCentimes ? fractionFormat : wholeFormat).format(value)} ${CURRENCY}`;
}

/**
 * Parses what an administrator types into a price box ("120", "120.5", "120,50",
 * "1 200") into centimes. Returns null for anything that is not a valid,
 * non-negative amount with at most two decimals.
 */
export function parseMADToCents(input: string | number): number | null {
  if (typeof input === "number") {
    if (!Number.isFinite(input) || input < 0) return null;
    return Math.round(input * 100);
  }
  const cleaned = input.trim().replace(/\s+/g, "").replace(",", ".");
  if (!/^\d+(\.\d{1,2})?$/.test(cleaned)) return null;
  const [whole, fraction = ""] = cleaned.split(".");
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
  return Number.isSafeInteger(cents) && cents <= 2_000_000_00 ? cents : null;
}

/** 12000 -> "120", 12050 -> "120.50" (for editing inside an <input>). */
export function centsToInput(cents: number | null | undefined): string {
  if (cents == null || !Number.isFinite(cents)) return "";
  const whole = Math.trunc(cents / 100);
  const rest = Math.abs(cents % 100);
  return rest === 0 ? String(whole) : `${whole}.${String(rest).padStart(2, "0")}`;
}
