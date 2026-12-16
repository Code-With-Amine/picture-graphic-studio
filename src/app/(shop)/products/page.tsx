import type { Metadata } from "next";
import { Suspense } from "react";
import { ProductBrowser, ProductBrowserSkeleton } from "@/components/shop/ProductBrowser";

export const metadata: Metadata = {
  title: "Shop posters & stickers",
  description: "Browse every StreamSphere poster and sticker. Filter by type, category and price, then preview any piece in your own space.",
  // Filtered views all point at the main listing.
  alternates: { canonical: "/products" },
};

export default function ProductsPage({ searchParams }: PageProps<"/products">) {
  return (
    <div className="container-page py-10 sm:py-14">
      <Suspense fallback={<ProductBrowserSkeleton />}>
        <ProductBrowser searchParams={searchParams} basePath="/products" />
      </Suspense>
    </div>
  );
}
