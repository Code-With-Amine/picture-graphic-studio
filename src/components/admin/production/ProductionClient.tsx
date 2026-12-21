"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";
import { listGallery, removeGeneratedGallery, saveGalleryImages } from "@/app/admin/_actions/gallery";
import { createGalleryBackend } from "@/lib/gallery/backend";
import { createSupabaseStore } from "@/lib/print/supabase-store";
import { ProductionWizard, type ProductionWizardProps } from "./ProductionWizard";

type ClientProps = Omit<ProductionWizardProps, "store" | "onChanged" | "publishAction" | "gallery"> & {
  /** The server action that publishes or unpublishes this product. */
  publishProduct: (productId: string, publish: boolean, options?: { allowIncompleteGallery?: boolean }) => Promise<{ ok: true } | { ok: false; error: string }>;
};

/** Binds the wizard to the real store (Server Actions + the private Storage bucket) and refreshes the page after changes. */
export function ProductionClient({ publishProduct, ...props }: ClientProps) {
  const router = useRouter();
  const store = useMemo(() => createSupabaseStore(props.productId), [props.productId]);
  const gallery = useMemo(() => createGalleryBackend(props.productId, { list: listGallery, save: saveGalleryImages, removeGenerated: removeGeneratedGallery }), [props.productId]);
  return <ProductionWizard {...props} store={store} gallery={gallery} publishAction={(publish, options) => publishProduct(props.productId, publish, options)} onChanged={() => router.refresh()} />;
}
