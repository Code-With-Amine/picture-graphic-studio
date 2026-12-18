import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader, PanelSkeleton } from "@/components/admin/ui";
import { TaxonomyManager } from "@/components/admin/TaxonomyManager";
import { adminListTaxa } from "@/lib/admin/queries";

export const metadata: Metadata = { title: "Categories" };

export default function CategoriesPage() {
  return (
    <>
      <PageHeader
        title="Categories"
        subtitle="Broad groups customers can filter by — for example Nature, Typography or Anime. A product has one category."
      />
      <Suspense fallback={<PanelSkeleton />}>
        <Categories />
      </Suspense>
    </>
  );
}

async function Categories() {
  const items = await adminListTaxa("categories");
  return <TaxonomyManager kind="categories" items={items} />;
}
