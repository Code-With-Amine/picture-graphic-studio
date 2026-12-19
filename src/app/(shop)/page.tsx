import { Suspense } from "react";
import { Hero, HeroWithData } from "@/components/home/Hero";
import {
  BrandFinale,
  CollectionsStrip,
  DiscoverGallery,
  DiscoverSkeleton,
  EmptyCatalogNotice,
  OrderSteps,
  Pillars,
  PrintStory,
  SpaceSection,
  StudioIntro,
} from "@/components/home/sections";
import { STORE_DEFAULTS } from "@/lib/data/mappers";

/**
 * The home page tells one story, carried by the orb: it appears in the hero, the six ways into
 * StreamSphere orbit around it, the collection opens up, a flat artwork becomes an object, the
 * studio and the room preview show what you can do — and the orb returns at the end.
 */
export default function HomePage() {
  return (
    <>
      <Suspense fallback={<Hero settings={STORE_DEFAULTS} />}>
        <HeroWithData />
      </Suspense>

      <Pillars />

      <Suspense fallback={<DiscoverSkeleton />}>
        <DiscoverGallery />
        <EmptyCatalogNotice />
      </Suspense>

      <PrintStory />

      <StudioIntro />

      <SpaceSection />

      <Suspense fallback={null}>
        <CollectionsStrip />
      </Suspense>

      <OrderSteps />

      <BrandFinale />
    </>
  );
}
