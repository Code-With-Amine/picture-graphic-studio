/** Small formatting helpers shared by the Creator Studio panels. */

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  return `${(n / 1024 / 1024).toFixed(n < 10 * 1024 * 1024 ? 1 : 0)} MB`;
}

export function formatMs(ms: number): string {
  return ms < 950 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;
}

export function formatNumber(n: number): string {
  return Math.round(n).toLocaleString("en");
}

/** A file-name-safe base ("My Logo (2).png" → "My-Logo-2"). */
export function safeName(input: string, fallback = "artwork"): string {
  const base = input
    .replace(/\.[a-z0-9]{1,5}$/i, "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^\w\- ]+/g, " ")
    .trim()
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .slice(0, 48);
  return base || fallback;
}

export type Unit = "cm" | "mm" | "in" | "px";

export const MM_PER: Record<Exclude<Unit, "px">, number> = { mm: 1, cm: 10, in: 25.4 };

export function toMm(value: number, unit: Exclude<Unit, "px">): number {
  return value * MM_PER[unit];
}

export function fromMm(mm: number, unit: Exclude<Unit, "px">): number {
  return mm / MM_PER[unit];
}

export function relativeTime(t: number, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  if (s < 86400 * 7) return `${Math.round(s / 86400)} d ago`;
  return new Date(t).toLocaleDateString("en", { day: "numeric", month: "short" });
}
