import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProductGrid } from "@/components/shop/ProductCard";
import { ProductGallery } from "@/components/shop/ProductGallery";
import { PurchasePanel } from "@/components/shop/PurchasePanel";
import { Chip, SectionHeading } from "@/components/ui/section";
import { ShelfSkeleton } from "@/components/home/sections";
import { getProductBySlug, getRelatedProducts } from "@/lib/data/catalog";
import type { ProductDetailData } from "@/lib/data/types";
import { getSiteUrl } from "@/lib/env";
import { isValidSlug } from "@/lib/slug";

export async function generateMetadata({ params }: PageProps<"/products/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  if (!isValidSlug(slug)) return { title: "Product not found", robots: { index: false } };
  const result = await getProductBySlug(slug);
  if (result.status !== "found") return { title: "Product not found", robots: { index: false } };

  const p = result.product;
  const title = p.seoTitle || p.name;
  const description =
    p.seoDescription || p.tagline || (p.description ? p.description.replace(/\s+/g, " ").slice(0, 160) : `${p.name} — a StreamSphere ${p.productType}.`);
  return {
    title,
    description,
    alternates: { canonical: `/products/${p.slug}` },
    openGraph: {
      type: "website",
      title,
      description,
      url: `/products/${p.slug}`,
      images: p.images[0] ? [{ url: p.images[0].url, alt: p.images[0].alt }] : undefined,
    },
  };
}

function JsonLd({ product }: { product: ProductDetailData }) {
  const prices = product.variants.map((v) => v.priceCents / 100);
  const data = {
    "@context": "https://schema.org",
    "@type": "Product",
    name: product.name,
    description: product.description ?? product.tagline ?? undefined,
    image: product.images.map((i) => i.url),
    category: product.category?.name,
    url: `${getSiteUrl()}/products/${product.slug}`,
    offers:
      prices.length > 0
        ? {
            "@type": "AggregateOffer",
            priceCurrency: "MAD",
            lowPrice: Math.min(...prices),
            highPrice: Math.max(...prices),
            offerCount: prices.length,
            availability: "https://schema.org/InStock",
          }
        : undefined,
  };
  // "<" is escaped so the JSON can never close the script element.
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, "\\u003c") }} />;
}

async function RelatedProducts({ product }: { product: ProductDetailData }) {
  const related = await getRelatedProducts(product.id, product.categoryId, product.productType);
  if (related.length === 0) return null;
  return (
    <section className="container-page mt-20" aria-label="Related products">
      <SectionHeading eyebrow="You may also like" title="More to explore" />
      <div className="mt-8">
        <ProductGrid products={related} />
      </div>
    </section>
  );
}

async function ProductContent({ params }: { params: PageProps<"/products/[slug]">["params"] }) {
  const { slug } = await params;
  if (!isValidSlug(slug)) notFound();

  const result = await getProductBySlug(slug);
  if (result.status === "error") throw new Error("The catalogue is temporarily unavailable.");
  if (result.status === "missing") notFound();
  const p = result.product;

  return (
    <>
      <div className="container-page py-8 sm:py-12">
        <nav aria-label="Breadcrumb" className="text-sm text-ink-muted">
          <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <li>
              <Link href="/" className="hover:text-ink">
                Home
              </Link>
            </li>
            <li aria-hidden="true">/</li>
            <li>
              <Link href={`/products?type=${p.productType}`} className="hover:text-ink">
                {p.productType === "poster" ? "Posters" : "Stickers"}
              </Link>
            </li>
            {p.category && (
              <>
                <li aria-hidden="true">/</li>
                <li>
                  <Link href={`/products?category=${p.category.slug}`} className="hover:text-ink">
                    {p.category.name}
                  </Link>
                </li>
              </>
            )}
            <li aria-hidden="true">/</li>
            <li aria-current="page" className="font-medium text-ink">
              {p.name}
            </li>
          </ol>
        </nav>

        <div className="mt-7 grid gap-10 lg:grid-cols-2 lg:gap-16">
          <div className="lg:sticky lg:top-28 lg:self-start">
            <ProductGallery images={p.images} name={p.name} />
          </div>

          <div>
            <div className="flex flex-wrap gap-2">
              <Chip tone="ink">{p.productType === "poster" ? "Poster" : "Sticker"}</Chip>
              {p.isNew && <Chip tone="gold">New</Chip>}
              {p.category && <Chip>{p.category.name}</Chip>}
            </div>
            <h1 className="mt-4 font-display text-4xl font-extrabold leading-tight tracking-tight text-balance sm:text-5xl">{p.name}</h1>
            {p.nameAr && (
              <p lang="ar" dir="rtl" className="mt-2 text-2xl font-semibold text-ink-soft">
                {p.nameAr}
              </p>
            )}
            {p.tagline && <p className="mt-4 text-lg leading-relaxed text-ink-muted text-pretty">{p.tagline}</p>}

            <PurchasePanel
              product={{ id: p.id, slug: p.slug, name: p.name, productType: p.productType, imageUrl: p.images[0]?.url ?? null, variants: p.variants }}
            />

            {(p.description || p.descriptionAr) && (
              <div className="mt-10 border-t border-paper-line pt-8">
                <h2 className="font-display text-xl font-bold tracking-tight">About this piece</h2>
                {p.description && <p className="mt-3 whitespace-pre-line text-[16px] leading-relaxed text-ink-soft text-pretty">{p.description}</p>}
                {p.descriptionAr && (
                  <p lang="ar" dir="rtl" className="mt-4 whitespace-pre-line text-[17px] leading-loose text-ink-soft">
                    {p.descriptionAr}
                  </p>
                )}
              </div>
            )}

            <dl className="mt-8 grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5 border-t border-paper-line pt-8 text-sm">
              <dt className="text-ink-muted">Type</dt>
              <dd className="font-medium">{p.productType === "poster" ? "Poster" : "Sticker"}</dd>
              {p.category && (
                <>
                  <dt className="text-ink-muted">Category</dt>
                  <dd className="font-medium">{p.category.name}</dd>
                </>
              )}
              {p.collections.length > 0 && (
                <>
                  <dt className="text-ink-muted">Collections</dt>
                  <dd className="flex flex-wrap gap-x-3 font-medium">
                    {p.collections.map((c) => (
                      <Link key={c.slug} href={`/collections/${c.slug}`} className="underline underline-offset-4 hover:text-gold-deep">
                        {c.name}
                      </Link>
                    ))}
                  </dd>
                </>
              )}
              {p.variants.length > 0 && (
                <>
                  <dt className="text-ink-muted">Available in</dt>
                  <dd className="font-medium">{[...new Set(p.variants.map((v) => v.sizeLabel))].join(" · ")}</dd>
                </>
              )}
            </dl>
          </div>
        </div>
      </div>

      <Suspense fallback={<ShelfSkeleton />}>
        <RelatedProducts product={p} />
      </Suspense>
      <JsonLd product={p} />
    </>
  );
}

function ProductPageSkeleton() {
  return (
    <div className="container-page py-8 sm:py-12" aria-hidden="true">
      <div className="skeleton h-4 w-64 rounded" />
      <div className="mt-7 grid gap-10 lg:grid-cols-2 lg:gap-16">
        <div className="skeleton aspect-[4/5] rounded-3xl" />
        <div className="space-y-4">
          <div className="skeleton h-6 w-32 rounded-full" />
          <div className="skeleton h-12 w-4/5 rounded" />
          <div className="skeleton h-5 w-2/3 rounded" />
          <div className="skeleton mt-8 h-9 w-40 rounded" />
          <div className="skeleton h-11 w-full rounded-full" />
          <div className="skeleton h-12 w-full rounded-full" />
        </div>
      </div>
    </div>
  );
}

export default function ProductPage({ params }: PageProps<"/products/[slug]">) {
  return (
    <Suspense fallback={<ProductPageSkeleton />}>
      <ProductContent params={params} />
    </Suspense>
  );
}
