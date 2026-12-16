import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/ui";
import { TaxonomyManager } from "@/components/admin/TaxonomyManager";
import { adminListTaxa } from "@/lib/admin/queries";

export const metadata: Metadata = { title: "Categories" };

export default async function CategoriesPage() {
  const items = await adminListTaxa("categories");
  return (
    <>
      <PageHeader
        title="Categories"
        subtitle="Broad groups customers can filter by — for example Nature, Typography or Anime. A product has one category."
      />
      <TaxonomyManager kind="categories" items={items} />
    </>
  );
}
