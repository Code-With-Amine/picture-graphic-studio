import type { Metadata } from "next";
import { Suspense } from "react";
import { CollectionGallery } from "@/components/shop/CollectionCards";
import { ButtonLink } from "@/components/ui/button";
import { EmptyState, SectionHeading } from "@/components/ui/section";
import { listCollections } from "@/lib/data/catalog";

export const metadata: Metadata = {
  title: "Collections",
  description: "Themed sets of StreamSphere posters and stickers that look good together.",
  alternates: { canonical: "/collections" },
};

async function CollectionGrid() {
  const collections = await listCollections();
  if (collections.length === 0) {
    return (
      <EmptyState
        title="Collections are coming soon"
        action={
          <ButtonLink href="/products" variant="outline">
            Browse all products
          </ButtonLink>
        }
      >
        We&apos;re putting together themed sets. In the meantime, everything is in the shop.
      </EmptyState>
    );
  }
  return <CollectionGallery collections={collections} eagerCount={3} headingLevel="h2" />;
}

export default function CollectionsPage() {
  return (
    <div className="container-page py-10 sm:py-14">
      <SectionHeading as="h1" eyebrow="Curated" title="Collections" subtitle="Themed sets of posters and stickers that look good together." />
      <div className="mt-10">
        <Suspense
          fallback={
            <div className="grid gap-x-8 gap-y-14 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="skeleton aspect-[4/5] rounded-[1.4rem]" />
              ))}
            </div>
          }
        >
          <CollectionGrid />
        </Suspense>
      </div>
    </div>
  );
}
