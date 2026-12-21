import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { Suspense } from "react";
import { deleteProduct } from "@/app/admin/_actions/products";
import { ConfirmButton } from "@/components/admin/ConfirmButton";
import { ProductForm } from "@/components/admin/ProductForm";
import { QuickGallery } from "@/components/admin/QuickGallery";
import { Card, Notice, PageHeader, PanelSkeleton, StatusBadge } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { adminGetProductForm, adminTaxonOptions } from "@/lib/admin/queries";
import { getProductionSummary } from "@/lib/print/queries";

export const metadata: Metadata = { title: "Edit product" };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

type Props = PageProps<"/admin/products/[id]">;

export default function EditProductPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<PanelSkeleton />}>
      <EditProduct params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function EditProduct({ params, searchParams }: Pick<Props, "params" | "searchParams">) {
  await requireAdmin();
  const { id } = await params;
  if (!UUID.test(id)) notFound();

  const [product, options, sp, production] = await Promise.all([adminGetProductForm(id), adminTaxonOptions(), searchParams, getProductionSummary(id)]);
  if (!product) notFound();

  return (
    <>
      <PageHeader title={product.name} subtitle={product.isPublished ? "Live in the shop." : "Draft — only you can see this product."} />
      <ProductForm
        // A fresh version after every save resets the form with the stored data.
        key={product.version}
        initial={product}
        categories={options.categories}
        collections={options.collections}
        justSaved={typeof sp.saved === "string"}
      />

      <div className="mt-6 space-y-6 pb-28">
        {!product.isCustomTemplate && (
          <QuickGallery
            key={product.version}
            productId={product.id}
            name={product.name}
            kind={product.productType}
            images={product.images}
            sizesMm={product.variants.flatMap((v) => (Number(v.widthMm) > 0 ? [Number(v.widthMm)] : []))}
            isPublished={product.isPublished}
            autoRun={typeof sp.saved === "string"}
          />
        )}
        <Card title="Print production" description="Cut-out, border and cut path, vector, mockups and the approved files that orders are printed from.">
          {production.available ? (
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="space-y-1.5 text-sm">
                {production.approved ? (
                  <p className="flex flex-wrap items-center gap-2"><StatusBadge tone="live">Version {production.approved.version} approved</StatusBadge><span className="text-ink-muted">{production.approved.print_mode === "vector" ? "prints as vector" : "prints as a high-resolution picture"}</span></p>
                ) : (
                  <p className="flex flex-wrap items-center gap-2"><StatusBadge tone="warn">No approved print artwork</StatusBadge><span className="text-ink-muted">orders for this product cannot be turned into print files yet</span></p>
                )}
                {production.drafts > 0 && <p className="text-ink-muted">{production.drafts} draft{production.drafts === 1 ? "" : "s"} in progress.</p>}
              </div>
              <Link href={`/admin/products/${product.id}/production`} className="inline-flex h-11 items-center rounded-full bg-ink px-6 text-sm font-semibold text-paper transition hover:bg-ink-soft">
                {production.approved ? "Open print production" : "Prepare for printing"}
              </Link>
            </div>
          ) : (
            <Notice tone="warn">{production.reason}</Notice>
          )}
        </Card>
        <Card title="Delete this product">
          <p className="text-sm leading-relaxed text-ink-muted">
            Removes the product, its sizes, photos and print files for good. To hide it temporarily, switch it to Draft instead.
          </p>
          <form action={deleteProduct} className="mt-4">
            <input type="hidden" name="id" value={product.id} />
            <ConfirmButton
              message={`Delete “${product.name}” for good? This can't be undone.`}
              className="inline-flex h-11 items-center rounded-full bg-blush-deep px-6 text-sm font-semibold text-white transition hover:bg-[#a23a32]"
            >
              Delete product
            </ConfirmButton>
          </form>
        </Card>
      </div>
    </>
  );
}
