import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ProductBrowser, ProductBrowserSkeleton } from "@/components/shop/ProductBrowser";
import { listCollections } from "@/lib/data/catalog";
import { isValidSlug } from "@/lib/slug";

export async function generateMetadata({ params }: PageProps<"/collections/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const collection = isValidSlug(slug) ? (await listCollections()).find((c) => c.slug === slug) : undefined;
  if (!collection) return { title: "Collection not found", robots: { index: false } };
  return {
    title: collection.name,
    description: collection.description ?? `The ${collection.name} collection of StreamSphere posters and stickers.`,
    alternates: { canonical: `/collections/${collection.slug}` },
  };
}

async function CollectionContent({ params, searchParams }: PageProps<"/collections/[slug]">) {
  const { slug } = await params;
  if (!isValidSlug(slug)) notFound();
  const collection = (await listCollections()).find((c) => c.slug === slug);
  if (!collection) notFound();

  return (
    <ProductBrowser
      searchParams={searchParams}
      basePath={`/collections/${collection.slug}`}
      fixed={{ collection: collection.slug }}
      heading={
        <div className="max-w-2xl">
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.18em] text-gold-deep">Collection</p>
          <h1 className="font-display text-4xl font-extrabold tracking-tight sm:text-5xl">{collection.name}</h1>
          {collection.nameAr && (
            <p lang="ar" dir="rtl" className="mt-2 text-2xl text-ink-soft">
              {collection.nameAr}
            </p>
          )}
          {collection.description && <p className="mt-4 text-lg leading-relaxed text-ink-muted text-pretty">{collection.description}</p>}
        </div>
      }
    />
  );
}

export default function CollectionPage(props: PageProps<"/collections/[slug]">) {
  return (
    <div className="container-page py-10 sm:py-14">
      <Suspense fallback={<ProductBrowserSkeleton />}>
        <CollectionContent {...props} />
      </Suspense>
    </div>
  );
}
