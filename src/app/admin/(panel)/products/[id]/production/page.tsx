import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { listGallery } from "@/app/admin/_actions/gallery";
import { publishProduct } from "@/app/admin/_actions/production";
import { Notice, PageHeader, PanelSkeleton } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { getProductionPage } from "@/lib/print/queries";
import { ProductionClient } from "@/components/admin/production/ProductionClient";

export const metadata: Metadata = { title: "Print production" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Props = PageProps<"/admin/products/[id]/production">;

export default function ProductionPage({ params }: Props) {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <Production params={params} />
    </Suspense>
  );
}

async function Production({ params }: Pick<Props, "params">) {
  await requireAdmin();
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const page = await getProductionPage(id);
  if (!page.available) {
    return (
      <>
        <PageHeader title="Print production" />
        <Notice tone="warn">{page.reason}</Notice>
      </>
    );
  }
  if ("notFound" in page) notFound();
  const { product, versions, settings } = page;
  const gallery = await listGallery(id);
  return (
    <>
      <PageHeader title={`Print production · ${product.name}`} subtitle={product.productType === "sticker" ? "Prepare the sticker for printing: cut-out, border, cut path, vector, gallery and approval." : "Prepare the poster for printing: size, frame, vector, gallery and approval."} />
      <ProductionClient
        productId={product.id}
        productName={product.name}
        kind={product.productType}
        variants={product.variants.filter((v) => v.isActive).map((v) => ({ sizeLabel: v.sizeLabel, material: v.material, widthMm: v.widthMm, heightMm: v.heightMm }))}
        settings={settings}
        versions={versions}
        initialGallery={gallery.ok ? gallery.rows : []}
        isPublished={product.isPublished}
        isTemplate={product.isCustomTemplate}
        publishProduct={publishProduct}
      />
    </>
  );
}
