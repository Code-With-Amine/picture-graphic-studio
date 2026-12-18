import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { deleteProduct } from "@/app/admin/_actions/products";
import { ConfirmButton } from "@/components/admin/ConfirmButton";
import { ProductForm } from "@/components/admin/ProductForm";
import { Card, PageHeader, PanelSkeleton } from "@/components/admin/ui";
import { requireAdmin } from "@/lib/admin/auth";
import { adminGetProductForm, adminTaxonOptions } from "@/lib/admin/queries";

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

  const [product, options, sp] = await Promise.all([adminGetProductForm(id), adminTaxonOptions(), searchParams]);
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

      <div className="mt-6 pb-28">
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
