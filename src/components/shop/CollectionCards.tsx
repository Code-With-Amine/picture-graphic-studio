import Image from "next/image";
import Link from "next/link";
import { ArtOrbit } from "@/components/brand/artworks";
import { ArrowRightIcon } from "@/components/ui/icons";
import type { Taxon } from "@/lib/data/types";

export const piecesLabel = (n: number) => (n > 0 ? `${n} ${n === 1 ? "piece" : "pieces"}` : null);

/** A collection's cover print with two more sheets fanned out behind it (they spread on hover). */
export function CollectionCover({ c, sizes, eager = false, className = "" }: { c: Taxon; sizes: string; eager?: boolean; className?: string }) {
  return (
    <span className={`relative block ${className}`}>
      <span
        className="absolute inset-0 rotate-[3deg] rounded-[1.4rem] bg-paper-white shadow-paper transition-transform duration-500 ease-soft group-hover:translate-x-2 group-hover:rotate-[6deg] motion-reduce:transition-none"
        aria-hidden="true"
      />
      <span
        className="absolute inset-0 -rotate-[2deg] rounded-[1.4rem] bg-paper-deep shadow-paper transition-transform duration-500 ease-soft group-hover:-translate-x-1.5 group-hover:-rotate-[4deg] motion-reduce:transition-none"
        aria-hidden="true"
      />
      <span className="relative block aspect-[4/5] overflow-hidden rounded-[1.4rem] bg-gradient-to-br from-sky/50 via-paper-deep to-gold/50 shadow-paper ring-1 ring-ink/5">
        {c.imageUrl ? (
          <Image
            src={c.imageUrl}
            alt=""
            fill
            sizes={sizes}
            quality={75}
            loading={eager ? "eager" : undefined}
            className="object-cover transition duration-700 ease-soft group-hover:scale-[1.04]"
          />
        ) : (
          <ArtOrbit />
        )}
      </span>
    </span>
  );
}

/** One collection on its own gets an editorial spread rather than a lonely card. */
export function CollectionFeature({ c, eager = false, headingLevel = "h3" }: { c: Taxon; eager?: boolean; headingLevel?: "h2" | "h3" }) {
  const Title = headingLevel;
  const count = piecesLabel(c.productCount);
  return (
    <Link
      href={`/collections/${c.slug}`}
      className="sd-depth group mat-paper relative grid items-center gap-10 overflow-hidden rounded-[2rem] p-6 ring-1 ring-ink/5 sm:p-10 md:grid-cols-[0.8fr_1.2fr] lg:gap-16 lg:p-14"
    >
      <span className="pointer-events-none absolute -right-24 -top-24 size-80 rounded-full bg-[radial-gradient(circle,rgb(217_185_120/0.25),transparent_65%)]" aria-hidden="true" />
      <CollectionCover c={c} eager={eager} sizes="(min-width: 768px) 30vw, 80vw" className="mx-auto w-full max-w-[18rem] md:max-w-[20rem]" />
      <span className="relative block">
        <span className="eyebrow block">Collection</span>
        <Title className="h-display mt-3 text-5xl sm:text-6xl">{c.name}</Title>
        {c.nameAr && (
          <span lang="ar" dir="rtl" className="mt-2 block text-2xl text-ink-soft">
            {c.nameAr}
          </span>
        )}
        {c.description && <span className="mt-4 block max-w-md text-[15px] leading-relaxed text-ink-muted text-pretty">{c.description}</span>}
        {count && <span className="mt-4 block text-sm font-medium text-ink-soft">{count}</span>}
        <span className="mt-8 inline-flex h-12 items-center gap-2 rounded-full bg-ink px-6 text-[15px] font-semibold text-paper transition duration-300 ease-soft group-hover:-translate-y-0.5 group-hover:shadow-float motion-reduce:group-hover:translate-y-0">
          View the collection <ArrowRightIcon size={16} />
        </span>
      </span>
    </Link>
  );
}

/** A grid tile: the fanned cover with the name and count underneath. */
export function CollectionTile({ c, sizes, eager = false, headingLevel = "h3" }: { c: Taxon; sizes: string; eager?: boolean; headingLevel?: "h2" | "h3" }) {
  const Title = headingLevel;
  const count = piecesLabel(c.productCount);
  return (
    <Link href={`/collections/${c.slug}`} className="group block rounded-[1.4rem]">
      <CollectionCover c={c} sizes={sizes} eager={eager} />
      <span className="mt-5 block px-1">
        <Title className="h-section text-[1.7rem]">{c.name}</Title>
        {c.nameAr && (
          <span lang="ar" dir="rtl" className="mt-0.5 block text-base text-ink-soft">
            {c.nameAr}
          </span>
        )}
        {count && <span className="mt-1 block text-sm text-ink-muted">{count}</span>}
      </span>
    </Link>
  );
}

/** Lays out any number of collections: a spread for one, a grid for more. */
export function CollectionGallery({ collections, eagerCount = 0, headingLevel = "h3" }: { collections: Taxon[]; eagerCount?: number; headingLevel?: "h2" | "h3" }) {
  if (collections.length === 1) return <CollectionFeature c={collections[0]} eager={eagerCount > 0} headingLevel={headingLevel} />;
  const cols = collections.length === 2 ? "sm:grid-cols-2" : collections.length === 3 ? "sm:grid-cols-2 lg:grid-cols-3" : "sm:grid-cols-2 lg:grid-cols-4";
  return (
    <ul className={`grid gap-x-8 gap-y-14 ${cols}`}>
      {collections.map((c, i) => (
        <li key={c.id} className="sd-depth">
          <CollectionTile c={c} eager={i < eagerCount} headingLevel={headingLevel} sizes="(min-width: 1024px) 28vw, (min-width: 640px) 45vw, 92vw" />
        </li>
      ))}
    </ul>
  );
}
