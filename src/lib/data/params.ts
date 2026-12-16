import { centsToInput, parseMADToCents } from "@/lib/money";
import { isValidSlug } from "@/lib/slug";
import { PRODUCT_SORTS, type ProductFilters, type ProductSort } from "./types";

export type RawSearchParams = Record<string, string | string[] | undefined>;

const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const SORT_IDS = PRODUCT_SORTS.map((s) => s.id) as string[];

/** Letters, digits, spaces, hyphen and apostrophe only — safe inside a PostgREST filter. */
export function cleanSearchTerm(raw: string | undefined): string {
  return (raw ?? "")
    .normalize("NFKC")
    .replace(/[^\p{L}\p{N}\s'’-]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 60);
}

/** Turns the URL's query string into validated filters (anything unknown is ignored). */
export function parseProductParams(raw: RawSearchParams): ProductFilters {
  const type = first(raw.type);
  const category = first(raw.category)?.trim();
  const collection = first(raw.collection)?.trim();
  const sort = first(raw.sort);
  const min = first(raw.min);
  const max = first(raw.max);
  const page = Number.parseInt(first(raw.page) ?? "1", 10);

  return {
    type: type === "poster" || type === "sticker" ? type : undefined,
    category: category && isValidSlug(category) ? category : undefined,
    collection: collection && isValidSlug(collection) ? collection : undefined,
    q: cleanSearchTerm(first(raw.q)) || undefined,
    sort: sort && SORT_IDS.includes(sort) ? (sort as ProductSort) : undefined,
    minPriceCents: min ? (parseMADToCents(min) ?? undefined) : undefined,
    maxPriceCents: max ? (parseMADToCents(max) ?? undefined) : undefined,
    page: Number.isFinite(page) && page > 1 ? Math.min(page, 500) : undefined,
  };
}

/** Builds a listing URL from filters (defaults are omitted so URLs stay short and canonical). */
export function productsHref(basePath: string, filters: ProductFilters, overrides: Partial<ProductFilters> = {}): string {
  const f = { ...filters, ...overrides };
  const params = new URLSearchParams();
  if (f.type) params.set("type", f.type);
  if (f.category) params.set("category", f.category);
  if (f.collection) params.set("collection", f.collection);
  if (f.q) params.set("q", f.q);
  if (f.sort && f.sort !== "featured") params.set("sort", f.sort);
  if (f.minPriceCents != null) params.set("min", centsToInput(f.minPriceCents));
  if (f.maxPriceCents != null) params.set("max", centsToInput(f.maxPriceCents));
  if (f.page && f.page > 1) params.set("page", String(f.page));
  const query = params.toString();
  return query ? `${basePath}?${query}` : basePath;
}
