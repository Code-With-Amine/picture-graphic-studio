import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { Suspense } from "react";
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
  return (
    <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {collections.map((c) => (
        <li key={c.id}>
          <Link
            href={`/collections/${c.slug}`}
            className="group relative flex aspect-[4/3] items-end overflow-hidden rounded-3xl bg-gradient-to-br from-sky/60 via-paper-deep to-gold/50 p-6 ring-1 ring-ink/5"
          >
            {c.imageUrl && <Image src={c.imageUrl} alt="" fill sizes="(min-width: 1024px) 30vw, 92vw" quality={75} className="object-cover transition duration-500 group-hover:scale-[1.04]" />}
            <span className="absolute inset-0 bg-gradient-to-t from-ink/75 via-ink/10 to-transparent" aria-hidden="true" />
            <span className="relative text-paper">
              <span className="block font-display text-2xl font-extrabold tracking-tight">{c.name}</span>
              {c.nameAr && (
                <span lang="ar" dir="rtl" className="block text-base text-paper/85">
                  {c.nameAr}
                </span>
              )}
              <span className="mt-1 block text-sm text-paper/80">
                {c.productCount} {c.productCount === 1 ? "piece" : "pieces"}
              </span>
            </span>
          </Link>
        </li>
      ))}
    </ul>
  );
}

export default function CollectionsPage() {
  return (
    <div className="container-page py-10 sm:py-14">
      <SectionHeading as="h1" eyebrow="Curated" title="Collections" subtitle="Themed sets of posters and stickers that look good together." />
      <div className="mt-10">
        <Suspense
          fallback={
            <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3" aria-hidden="true">
              {[0, 1, 2].map((i) => (
                <div key={i} className="skeleton aspect-[4/3] rounded-3xl" />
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
