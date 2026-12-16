import { Suspense } from "react";
import { Hero, HeroWithData } from "@/components/home/Hero";
import {
  CollectionsStrip,
  CreatePromo,
  EmptyCatalogNotice,
  OrderSteps,
  PreviewPromo,
  ProductShelf,
  ShelfSkeleton,
  TypeTiles,
} from "@/components/home/sections";
import { STORE_DEFAULTS } from "@/lib/data/mappers";

export default function HomePage() {
  return (
    <>
      <Suspense fallback={<Hero settings={STORE_DEFAULTS} />}>
        <HeroWithData />
      </Suspense>

      <TypeTiles />

      <Suspense fallback={<ShelfSkeleton />}>
        <ProductShelf eyebrow="Featured" title="Hand-picked for you" subtitle="The pieces we love most right now." filters={{ featuredOnly: true, sort: "featured" }} href="/products?sort=featured" priorityCount={4} />
        <EmptyCatalogNotice />
      </Suspense>

      <PreviewPromo />

      <Suspense fallback={<ShelfSkeleton />}>
        <ProductShelf eyebrow="Just in" title="New arrivals" filters={{ sort: "newest" }} href="/products?sort=newest" />
      </Suspense>

      <CreatePromo />

      <Suspense fallback={null}>
        <CollectionsStrip />
      </Suspense>

      <OrderSteps />
    </>
  );
}
