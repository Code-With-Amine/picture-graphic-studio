import Link from "next/link";
import type { ReactNode } from "react";
import { ButtonLink } from "@/components/ui/button";
import { CloseIcon, SearchIcon } from "@/components/ui/icons";
import { EmptyState } from "@/components/ui/section";
import { listCategories, listCollections, listProducts } from "@/lib/data/catalog";
import { parseProductParams, productsHref, type RawSearchParams } from "@/lib/data/params";
import type { ProductFilters } from "@/lib/data/types";
import { formatMAD } from "@/lib/money";
import { FilterPanel } from "./FilterPanel";
import { Pagination } from "./Pagination";
import { ProductGrid, ProductGridSkeleton } from "./ProductCard";

function ActiveChips({ basePath, filters, categoryName }: { basePath: string; filters: ProductFilters; categoryName?: string }) {
  const chips: { label: string; href: string }[] = [];
  const without = (overrides: Partial<ProductFilters>) => productsHref(basePath, filters, { page: undefined, ...overrides });
  if (filters.q) chips.push({ label: `“${filters.q}”`, href: without({ q: undefined }) });
  if (filters.type) chips.push({ label: filters.type === "poster" ? "Posters" : "Stickers", href: without({ type: undefined }) });
  if (filters.category) chips.push({ label: categoryName ?? filters.category, href: without({ category: undefined }) });
  if (filters.minPriceCents != null) chips.push({ label: `From ${formatMAD(filters.minPriceCents)}`, href: without({ minPriceCents: undefined }) });
  if (filters.maxPriceCents != null) chips.push({ label: `Up to ${formatMAD(filters.maxPriceCents)}`, href: without({ maxPriceCents: undefined }) });
  if (chips.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-2" aria-label="Active filters">
      {chips.map((c) => (
        <li key={c.label}>
          <Link
            href={c.href}
            className="inline-flex items-center gap-1.5 rounded-full bg-paper-deep py-1.5 pl-3.5 pr-2.5 text-sm font-medium transition hover:bg-paper-line"
            aria-label={`Remove filter: ${c.label}`}
          >
            {c.label}
            <CloseIcon size={14} />
          </Link>
        </li>
      ))}
    </ul>
  );
}

/**
 * The shop grid with filters, sorting and pagination. `fixed` pins filters that
 * come from the route itself (e.g. the collection page).
 */
export async function ProductBrowser({
  searchParams,
  basePath,
  fixed = {},
  heading,
}: {
  searchParams: Promise<RawSearchParams>;
  basePath: string;
  fixed?: Partial<ProductFilters>;
  heading?: ReactNode;
}) {
  const filters: ProductFilters = { ...parseProductParams(await searchParams), ...fixed };
  const [result, categories, collections] = await Promise.all([listProducts(filters), listCategories(), listCollections()]);

  const categoryName = categories.find((c) => c.slug === filters.category)?.name;
  const title = filters.q
    ? `Results for “${filters.q}”`
    : filters.type === "poster"
      ? "Posters"
      : filters.type === "sticker"
        ? "Stickers"
        : "All products";
  const anyFilter = !!(filters.q || filters.type || filters.category || filters.minPriceCents != null || filters.maxPriceCents != null);

  return (
    <>
      {heading ?? (
        <div className="max-w-3xl">
          <p className="eyebrow eyebrow-rule mb-3">The shop</p>
          <h1 className="h-display text-[2.6rem] leading-[1.02] text-balance sm:text-6xl">{title}</h1>
          {categoryName && <p className="mt-3 text-lg text-ink-muted">in {categoryName}</p>}
        </div>
      )}

      <div className="mt-10 grid gap-10 lg:grid-cols-[17rem_1fr]">
        <aside aria-label="Filters" className="lg:sticky lg:top-28 lg:self-start">
          <FilterPanel basePath={basePath} filters={filters} categories={categories} collections={fixed.collection ? null : collections} />
        </aside>

        <section aria-label="Products" aria-live="polite">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-ink-muted">
              <span className="font-semibold text-ink">{result.total}</span> {result.total === 1 ? "piece" : "pieces"}
            </p>
            <ActiveChips basePath={basePath} filters={filters} categoryName={categoryName} />
          </div>

          {result.items.length > 0 ? (
            <>
              <ProductGrid products={result.items} priorityCount={4} headingLevel="h2" />
              <Pagination page={result.page} pageCount={result.pageCount} hrefFor={(page) => productsHref(basePath, filters, { page })} />
            </>
          ) : anyFilter ? (
            <EmptyState
              title="Nothing matches those filters"
              icon={<SearchIcon size={22} />}
              action={
                <ButtonLink href={basePath} variant="outline">
                  Clear filters
                </ButtonLink>
              }
            >
              Try a different search, or remove a filter to see more pieces.
            </EmptyState>
          ) : (
            <EmptyState
              title="No pieces here yet"
              icon={<SearchIcon size={22} />}
              action={
                <ButtonLink href="/create" variant="gold">
                  Create your own artwork
                </ButtonLink>
              }
            >
              New posters and stickers are added regularly. Check back soon.
            </EmptyState>
          )}
        </section>
      </div>
    </>
  );
}

export function ProductBrowserSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="skeleton h-12 w-64 rounded" />
      <div className="mt-10 grid gap-10 lg:grid-cols-[17rem_1fr]">
        <div className="hidden space-y-4 lg:block">
          <div className="skeleton h-11 rounded-xl" />
          <div className="skeleton h-11 rounded-xl" />
          <div className="skeleton h-40 rounded-xl" />
        </div>
        <ProductGridSkeleton count={8} />
      </div>
    </div>
  );
}
