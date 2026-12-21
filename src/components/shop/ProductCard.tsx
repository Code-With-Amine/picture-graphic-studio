import Image from "next/image";
import Link from "next/link";
import { Chip } from "@/components/ui/section";
import type { ProductCardData } from "@/lib/data/types";
import { isGeneratedUrl } from "@/lib/gallery/kinds";
import { Price } from "./Price";

const SIZES = "(min-width: 1280px) 22vw, (min-width: 1024px) 30vw, (min-width: 640px) 45vw, 92vw";

/** Shown when a product has no photo yet. */
function ImagePlaceholder({ type }: { type: ProductCardData["productType"] }) {
  return (
    <div className="grain absolute inset-0 flex items-center justify-center bg-gradient-to-br from-paper-deep via-paper to-gold/30" aria-hidden="true">
      <svg viewBox="0 0 80 100" className="w-1/3 text-ink/25" fill="none" stroke="currentColor" strokeWidth="2.5">
        {type === "poster" ? (
          <>
            <rect x="8" y="6" width="64" height="88" rx="3" />
            <path d="m16 78 16-20 12 12 10-14 10 22" />
            <circle cx="52" cy="28" r="6" />
          </>
        ) : (
          <>
            <path d="M12 22a10 10 0 0 1 10-10h36a10 10 0 0 1 10 10v36a10 10 0 0 1-10 10H46L28 86V68H22A10 10 0 0 1 12 58V22Z" />
            <circle cx="40" cy="40" r="10" />
          </>
        )}
      </svg>
    </div>
  );
}

export function ProductCard({ product: p, priority = false, headingLevel: Heading = "h3" }: { product: ProductCardData; priority?: boolean; headingLevel?: "h2" | "h3" }) {
  const hasVariants = p.variantCount > 0;
  return (
    <article className="group relative flex flex-col">
      {/* The photo sits in a paper mount, like a print; on hover it lifts and tips towards you. */}
      <div className="relative rounded-[1.4rem] bg-[#fffdf8] p-1.5 shadow-paper ring-1 ring-ink/5 transition-[transform,box-shadow] duration-500 ease-soft [transform:perspective(900px)] group-hover:shadow-float group-hover:[transform:perspective(900px)_translateY(-6px)_rotateX(3deg)] group-focus-within:shadow-float motion-reduce:group-hover:[transform:none]">
      <div className="relative aspect-[4/5] overflow-hidden rounded-[1.05rem] bg-paper-deep">
        {p.imageUrl ? (
          <>
            <Image
              src={p.imageUrl}
              alt={p.imageAlt === p.name ? "" : p.imageAlt}
              fill
              sizes={SIZES}
              quality={75}
              unoptimized={isGeneratedUrl(p.imageUrl)}
              loading={priority ? "eager" : undefined}
              fetchPriority={priority ? "high" : undefined}
              className={`object-cover transition duration-500 ${p.hoverImageUrl ? "group-hover:opacity-0" : "group-hover:scale-[1.03]"}`}
            />
            {p.hoverImageUrl && (
              <Image
                src={p.hoverImageUrl}
                alt=""
                fill
                sizes={SIZES}
                quality={75}
                unoptimized={isGeneratedUrl(p.hoverImageUrl)}
                className="object-cover opacity-0 transition duration-500 group-hover:opacity-100"
              />
            )}
          </>
        ) : (
          <ImagePlaceholder type={p.productType} />
        )}

        {/* Light glancing across the paper on hover. */}
        <div
          className="pointer-events-none absolute inset-0 -translate-x-full bg-[linear-gradient(105deg,transparent_35%,rgb(255_255_255/0.28)_50%,transparent_65%)] transition-transform duration-1000 ease-soft group-hover:translate-x-full motion-reduce:hidden"
          aria-hidden="true"
        />
        <div className="pointer-events-none absolute left-3 top-3 flex flex-wrap gap-1.5">
          {p.isNew && <Chip tone="gold">New</Chip>}
          {p.compareAtFromCents && <Chip tone="blush">Sale</Chip>}
        </div>
      </div>
      </div>

      <div className="mt-4 flex flex-1 flex-col px-1">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-ink-muted">
          {p.productType === "poster" ? "Poster" : "Sticker"}
          {p.categoryName ? ` · ${p.categoryName}` : ""}
        </p>
        <Heading className="mt-1 font-display text-[17px] font-semibold leading-snug tracking-tight">
          <Link href={`/products/${p.slug}`} className="rounded after:absolute after:inset-0 after:content-['']">
            {p.name}
          </Link>
        </Heading>
        {p.nameAr && (
          <p lang="ar" dir="rtl" className="mt-0.5 text-[15px] leading-snug text-ink-muted">
            {p.nameAr}
          </p>
        )}
        <div className="mt-auto pt-2.5">
          {hasVariants ? (
            <Price cents={p.priceFromCents} compareAtCents={p.compareAtFromCents} from={p.variantCount > 1} />
          ) : (
            <p className="text-sm text-ink-muted">Coming soon</p>
          )}
        </div>
      </div>
    </article>
  );
}

/** `headingLevel` is the level of each card's title: h2 when the page's h1 leads straight into the grid, h3 under a section heading. */
export function ProductGrid({ products, priorityCount = 0, headingLevel }: { products: ProductCardData[]; priorityCount?: number; headingLevel?: "h2" | "h3" }) {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-9 sm:gap-x-6 lg:grid-cols-3 xl:grid-cols-4">
      {products.map((p, i) => (
        <li key={p.id}>
          <ProductCard product={p} priority={i < priorityCount} headingLevel={headingLevel} />
        </li>
      ))}
    </ul>
  );
}

export function ProductGridSkeleton({ count = 8 }: { count?: number }) {
  return (
    <ul className="grid grid-cols-2 gap-x-4 gap-y-9 sm:gap-x-6 lg:grid-cols-3 xl:grid-cols-4" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <li key={i}>
          <div className="skeleton aspect-[4/5] rounded-[1.4rem]" />
          <div className="skeleton mt-4 h-3 w-1/3 rounded" />
          <div className="skeleton mt-2.5 h-4 w-4/5 rounded" />
          <div className="skeleton mt-3 h-4 w-1/4 rounded" />
        </li>
      ))}
    </ul>
  );
}
