import type { Metadata } from "next";
import { PageHeader } from "@/components/admin/ui";
import { ProductForm } from "@/components/admin/ProductForm";
import { blankVariant, type ProductFormValues } from "@/components/admin/product-form-types";
import { requireAdmin } from "@/lib/admin/auth";
import { adminTaxonOptions } from "@/lib/admin/queries";

export const metadata: Metadata = { title: "New product" };

export default async function NewProductPage() {
  await requireAdmin();
  const { categories, collections } = await adminTaxonOptions();

  const initial: ProductFormValues = {
    id: "", // generated in the browser on first save
    isNew: true,
    version: "new",
    slug: "",
    name: "",
    nameAr: "",
    tagline: "",
    description: "",
    descriptionAr: "",
    productType: "poster",
    categoryId: "",
    isPublished: false,
    isFeatured: false,
    isCustomTemplate: false,
    sortOrder: "0",
    seoTitle: "",
    seoDescription: "",
    artworkPath: null,
    artworkUrl: null,
    variants: [blankVariant()],
    images: [],
    collectionIds: [],
    printFiles: [],
  };

  return (
    <>
      <PageHeader title="New product" subtitle="Start as a draft: nothing is visible to customers until you switch it to Published." />
      <ProductForm key="new" initial={initial} categories={categories} collections={collections} />
    </>
  );
}
