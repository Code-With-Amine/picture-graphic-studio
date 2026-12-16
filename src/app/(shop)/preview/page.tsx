import type { Metadata } from "next";
import { Suspense } from "react";
import { StudioLoader, StudioSkeleton } from "@/components/preview/StudioLoader";
import { listPreviewProducts } from "@/lib/data/catalog";
import type { RawSearchParams } from "@/lib/data/params";

export const metadata: Metadata = {
  title: "Try it in your space",
  description:
    "See a StreamSphere poster or sticker on your own wall, laptop or phone before you order. Add a photo and place it — everything stays in your browser.",
  alternates: { canonical: "/preview" },
};

export default function PreviewPage({ searchParams }: PageProps<"/preview">) {
  return (
    <div className="container-page py-10 sm:py-14">
      <header className="mb-8 max-w-3xl">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-sky-deep">Preview studio</p>
        <h1 className="mt-2 font-display text-4xl font-extrabold tracking-tight sm:text-5xl">Try it in your space</h1>
        <p className="mt-3 text-lg leading-relaxed text-ink-muted text-pretty">
          Add a photo of your wall, bedroom, laptop or phone. We&apos;ll find a good spot, place your pick there and match the room&apos;s light and shadows. Nudge it, resize it,
          tilt it to fit — then order what you love.
        </p>
      </header>
      <Suspense fallback={<StudioSkeleton />}>
        <StudioData searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function StudioData({ searchParams }: { searchParams: Promise<RawSearchParams> }) {
  const [params, products] = await Promise.all([searchParams, listPreviewProducts()]);
  const slug = typeof params.product === "string" ? params.product : null;
  const variant = typeof params.variant === "string" ? params.variant : null;
  const initial = slug ? products.find((p) => p.slug === slug) : undefined;
  return (
    <StudioLoader
      products={products}
      initialProductId={initial?.id ?? null}
      initialVariantId={initial && variant && initial.variants.some((v) => v.id === variant) ? variant : null}
    />
  );
}
