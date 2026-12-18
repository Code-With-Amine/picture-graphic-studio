import type { Metadata } from "next";
import { Suspense } from "react";
import { PageHeader, PanelSkeleton } from "@/components/admin/ui";
import { TaxonomyManager } from "@/components/admin/TaxonomyManager";
import { adminListTaxa } from "@/lib/admin/queries";

export const metadata: Metadata = { title: "Collections" };

export default function CollectionsPage() {
  return (
    <>
      <PageHeader
        title="Collections"
        subtitle="Curated sets that can mix posters and stickers — for example “Summer 2027” or “Workspace essentials”. A product can belong to several."
      />
      <Suspense fallback={<PanelSkeleton />}>
        <Collections />
      </Suspense>
    </>
  );
}

async function Collections() {
  const items = await adminListTaxa("collections");
  return <TaxonomyManager kind="collections" items={items} />;
}
