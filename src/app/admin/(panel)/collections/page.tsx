import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/ui";
import { TaxonomyManager } from "@/components/admin/TaxonomyManager";
import { adminListTaxa } from "@/lib/admin/queries";

export const metadata: Metadata = { title: "Collections" };

export default async function CollectionsPage() {
  const items = await adminListTaxa("collections");
  return (
    <>
      <PageHeader
        title="Collections"
        subtitle="Curated sets that can mix posters and stickers — for example “Summer 2027” or “Workspace essentials”. A product can belong to several."
      />
      <TaxonomyManager kind="collections" items={items} />
    </>
  );
}
