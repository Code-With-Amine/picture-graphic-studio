import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { ChevronDownIcon } from "@/components/ui/icons";
import { centsToInput } from "@/lib/money";
import { productsHref } from "@/lib/data/params";
import { PRODUCT_SORTS, type ProductFilters, type Taxon } from "@/lib/data/types";
import { AutoSubmitSelect } from "./AutoSubmitSelect";

function NavList({ label, items }: { label: string; items: { href: string; text: string; count?: number; active: boolean }[] }) {
  if (items.length === 0) return null;
  return (
    <nav aria-label={label}>
      <h3 className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-muted">{label}</h3>
      <ul className="mt-3 space-y-0.5">
        {items.map((item) => (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={item.active ? "true" : undefined}
              className={`flex items-center justify-between gap-3 rounded-full px-3.5 py-2 text-[15px] transition duration-300 ease-soft ${
                item.active
                  ? "bg-paper-white font-semibold text-ink shadow-[inset_0_1px_0_rgb(255_255_255/0.9),0_6px_14px_-8px_rgb(74_56_24/0.4)] ring-1 ring-ink/[0.07]"
                  : "text-ink-soft hover:bg-paper-white/70 hover:text-ink"
              }`}
            >
              <span className="flex items-center gap-2">
                {item.active && <span aria-hidden="true" className="size-1.5 rounded-full bg-gold" />}
                {item.text}
              </span>
              {item.count != null && <span className="text-xs tabular-nums text-ink-muted">{item.count}</span>}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}

const fieldClass =
  "h-11 w-full rounded-full border border-ink/10 bg-paper-white/80 px-4 text-[15px] shadow-[inset_0_1px_0_rgb(255_255_255/0.9)] outline-none transition " +
  "placeholder:text-ink-muted/65 hover:bg-paper-white focus:border-ink/40 focus:bg-paper-white focus:ring-4 focus:ring-gold/20";

function FilterBody({
  idp,
  basePath,
  filters,
  categories,
  collections,
}: {
  idp: string;
  basePath: string;
  filters: ProductFilters;
  categories: Taxon[];
  collections: Taxon[] | null;
}) {
  const href = (overrides: Partial<ProductFilters>) => productsHref(basePath, filters, { page: undefined, ...overrides });
  const hasFilters = !!(filters.type || filters.category || filters.q || filters.minPriceCents != null || filters.maxPriceCents != null || (collections && filters.collection));

  return (
    <div className="space-y-8">
      <form action={basePath} method="get" role="search" className="space-y-5">
        {filters.type && <input type="hidden" name="type" value={filters.type} />}
        {filters.category && <input type="hidden" name="category" value={filters.category} />}
        {collections && filters.collection && <input type="hidden" name="collection" value={filters.collection} />}

        <div>
          <label htmlFor={`${idp}-q`} className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-muted">
            Search
          </label>
          <input id={`${idp}-q`} name="q" type="search" defaultValue={filters.q ?? ""} placeholder="Name or keyword" maxLength={60} className={`${fieldClass} mt-2`} />
        </div>

        <div>
          <label htmlFor={`${idp}-sort`} className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-muted">
            Sort by
          </label>
          <AutoSubmitSelect id={`${idp}-sort`} name="sort" defaultValue={filters.sort ?? "featured"} className={`${fieldClass} mt-2`}>
            {PRODUCT_SORTS.map((s) => (
              <option key={s.id} value={s.id}>
                {s.label}
              </option>
            ))}
          </AutoSubmitSelect>
        </div>

        <fieldset>
          <legend className="text-[11px] font-semibold uppercase tracking-[0.18em] text-ink-muted">Price (MAD)</legend>
          <div className="mt-2 flex items-center gap-2">
            <label htmlFor={`${idp}-min`} className="sr-only">
              Minimum price
            </label>
            <input id={`${idp}-min`} name="min" inputMode="decimal" placeholder="Min" defaultValue={centsToInput(filters.minPriceCents)} className={fieldClass} />
            <span aria-hidden="true" className="text-ink-muted">
              –
            </span>
            <label htmlFor={`${idp}-max`} className="sr-only">
              Maximum price
            </label>
            <input id={`${idp}-max`} name="max" inputMode="decimal" placeholder="Max" defaultValue={centsToInput(filters.maxPriceCents)} className={fieldClass} />
          </div>
        </fieldset>

        <div className="flex gap-2">
          <button type="submit" className={buttonClass({ size: "sm", className: "flex-1" })}>
            Apply
          </button>
          {hasFilters && (
            <Link href={basePath} className={buttonClass({ size: "sm", variant: "outline" })}>
              Clear
            </Link>
          )}
        </div>
      </form>

      <NavList
        label="Type"
        items={[
          { href: href({ type: undefined }), text: "All", active: !filters.type },
          { href: href({ type: "poster" }), text: "Posters", active: filters.type === "poster" },
          { href: href({ type: "sticker" }), text: "Stickers", active: filters.type === "sticker" },
        ]}
      />
      <NavList
        label="Category"
        items={categories.map((c) => ({
          href: href({ category: filters.category === c.slug ? undefined : c.slug }),
          text: c.name,
          count: c.productCount,
          active: filters.category === c.slug,
        }))}
      />
      {collections && (
        <NavList
          label="Collection"
          items={collections.map((c) => ({
            href: href({ collection: filters.collection === c.slug ? undefined : c.slug }),
            text: c.name,
            count: c.productCount,
            active: filters.collection === c.slug,
          }))}
        />
      )}
    </div>
  );
}

/**
 * Filters. On phones the panel collapses into a <details>; from `lg` up it is a
 * permanent sidebar. (Two copies of the markup, so each has its own field ids.)
 */
export function FilterPanel(props: { basePath: string; filters: ProductFilters; categories: Taxon[]; collections: Taxon[] | null }) {
  return (
    <>
      <details className="group rounded-[1.4rem] border border-ink/10 bg-paper-white/70 shadow-[inset_0_1px_0_rgb(255_255_255/0.9)] backdrop-blur-sm lg:hidden">
        <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-3.5 font-semibold [&::-webkit-details-marker]:hidden">
          Filters &amp; sort
          <span className="text-ink-muted transition duration-300 group-open:rotate-180" aria-hidden="true">
            <ChevronDownIcon size={18} />
          </span>
        </summary>
        <div className="border-t border-ink/[0.08] p-5">
          <FilterBody idp="m" {...props} />
        </div>
      </details>
      <div className="hidden rounded-[1.75rem] bg-paper-white/40 p-5 ring-1 ring-ink/[0.06] lg:block">
        <FilterBody idp="d" {...props} />
      </div>
    </>
  );
}
