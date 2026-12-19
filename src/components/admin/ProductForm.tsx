"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { attachPrintFiles, saveProduct } from "@/app/admin/_actions/products";
import { Button } from "@/components/ui/button";
import { productSchema, fieldErrors } from "@/lib/admin/schemas";
import { checkImageFile, removeObjects, uploadImage, uploadPrintFile } from "@/lib/admin/upload";
import { BUCKETS } from "@/lib/storage";
import { parseMADToCents } from "@/lib/money";
import { slugify } from "@/lib/slug";
import type { ProductType } from "@/lib/data/types";
import { ArtworkField, PhotoManager } from "./PhotoManager";
import { PrintFilesManager } from "./PrintFilesManager";
import { VariantEditor } from "./VariantEditor";
import { newKey, type FormImage, type ProductFormValues, type TaxonOption } from "./product-form-types";
import { Card, Field, inputClass, textareaClass } from "./ui";

const MAX_PHOTOS = 12;
const optionalInt = (text: string): number | null => {
  const n = Number.parseInt(text.trim(), 10);
  return text.trim() !== "" && Number.isFinite(n) ? n : null;
};

interface Banner {
  tone: "ok" | "error" | "warn";
  text: string;
}

/** Turns the form state into the payload the Server Action (and zod) expect. */
function buildPayload(
  v: ProductFormValues,
  id: string,
  uploaded: { images: Record<string, string>; artworkPath: string | null },
): { payload: unknown; errors: Record<string, string> } {
  const errors: Record<string, string> = {};

  const variants = v.variants.map((x, i) => {
    const price = parseMADToCents(x.price);
    if (price == null) errors[`variants.${i}.price_cents`] = "Enter a price like 120 or 120.50";
    let compare: number | null = null;
    if (x.compareAt.trim()) {
      compare = parseMADToCents(x.compareAt);
      if (compare == null) errors[`variants.${i}.compare_at_price_cents`] = "Enter a price like 150";
    }
    return {
      id: x.id,
      size_label: x.sizeLabel,
      material: x.material,
      width_mm: optionalInt(x.widthMm),
      height_mm: optionalInt(x.heightMm),
      price_cents: price ?? 0,
      compare_at_price_cents: compare,
      sku: x.sku,
      is_active: x.isActive,
      sort_order: i,
    };
  });

  const payload = {
    id,
    slug: v.slug,
    name: v.name,
    name_ar: v.nameAr,
    tagline: v.tagline,
    description: v.description,
    description_ar: v.descriptionAr,
    product_type: v.productType,
    category_id: v.categoryId || null,
    is_published: v.isPublished,
    is_featured: v.isFeatured,
    is_custom_template: v.isCustomTemplate,
    artwork_path: uploaded.artworkPath ?? v.artworkPath,
    sort_order: optionalInt(v.sortOrder) ?? 0,
    seo_title: v.seoTitle,
    seo_description: v.seoDescription,
    variants,
    images: v.images.map((img, i) => ({
      id: img.id,
      // Photos not uploaded yet use a placeholder path while validating.
      path: img.path ?? uploaded.images[img.key] ?? "pending/photo",
      alt_text: img.alt,
      sort_order: i,
    })),
    collection_ids: v.collectionIds,
  };

  return { payload, errors };
}

export function ProductForm({
  initial,
  categories,
  collections,
  justSaved,
}: {
  initial: ProductFormValues;
  categories: TaxonOption[];
  collections: TaxonOption[];
  justSaved?: boolean;
}) {
  const router = useRouter();
  const [v, setV] = useState<ProductFormValues>(initial);
  const [slugTouched, setSlugTouched] = useState(!initial.isNew);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [banner, setBanner] = useState<Banner | null>(
    justSaved
      ? {
          tone: "ok",
          text: !initial.isPublished
            ? "Saved as a draft. Customers can't see it until you publish it."
            : initial.isCustomTemplate
              ? "Saved. As a template, its sizes and prices are offered in “Create your own artwork”; it is not listed in the shop."
              : "Saved — this product is live in the shop.",
        }
      : null,
  );

  // Files chosen but not uploaded yet (they upload when you press Save).
  const [photoFiles, setPhotoFiles] = useState<Record<string, File>>({});
  const [artworkFile, setArtworkFile] = useState<File | null>(null);
  const [artworkPreview, setArtworkPreview] = useState<string | null>(null);
  const [printQueue, setPrintQueue] = useState<File[]>([]);
  const blobUrls = useRef<Set<string>>(new Set());

  useEffect(() => {
    const urls = blobUrls.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const update = (patch: Partial<ProductFormValues>) => {
    setV((prev) => ({ ...prev, ...patch }));
    setDirty(true);
  };
  const blobUrl = (file: File) => {
    const url = URL.createObjectURL(file);
    blobUrls.current.add(url);
    return url;
  };

  // ---- photos ---------------------------------------------------------------
  const addPhotos = (files: File[]) => {
    const problems: string[] = [];
    const accepted: { image: FormImage; file: File }[] = [];
    for (const file of files) {
      if (v.images.length + accepted.length >= MAX_PHOTOS) {
        problems.push(`Only ${MAX_PHOTOS} photos fit on one product.`);
        break;
      }
      const problem = checkImageFile(file);
      if (problem) problems.push(problem);
      else accepted.push({ image: { key: newKey("i"), url: blobUrl(file), alt: "" }, file });
    }
    if (accepted.length) {
      setPhotoFiles((prev) => ({ ...prev, ...Object.fromEntries(accepted.map((a) => [a.image.key, a.file])) }));
      update({ images: [...v.images, ...accepted.map((a) => a.image)] });
    }
    setBanner(problems.length ? { tone: "warn", text: problems.join(" ") } : null);
  };
  const removePhoto = (key: string) => {
    setPhotoFiles((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    update({ images: v.images.filter((i) => i.key !== key) });
  };
  const movePhoto = (key: string, delta: -1 | 1) => {
    const i = v.images.findIndex((x) => x.key === key);
    const j = i + delta;
    if (i < 0 || j < 0 || j >= v.images.length) return;
    const next = [...v.images];
    [next[i], next[j]] = [next[j], next[i]];
    update({ images: next });
  };

  // ---- artwork --------------------------------------------------------------
  const pickArtwork = (file: File) => {
    const problem = checkImageFile(file);
    if (problem) return setBanner({ tone: "warn", text: problem });
    setArtworkFile(file);
    setArtworkPreview(blobUrl(file));
    setDirty(true);
    setBanner(null);
  };
  const clearArtwork = () => {
    setArtworkFile(null);
    setArtworkPreview(null);
    update({ artworkPath: null, artworkUrl: null });
  };

  // ---- save -----------------------------------------------------------------
  async function submit() {
    if (busy) return;
    setBanner(null);
    const id = v.id || crypto.randomUUID();

    // 1. Validate before anything is uploaded.
    const draft = buildPayload(v, id, { images: {}, artworkPath: null });
    const parsed = productSchema.safeParse(draft.payload);
    const found = { ...draft.errors, ...(parsed.success ? {} : fieldErrors(parsed.error)) };
    if (Object.keys(found).length > 0) {
      setErrors(found);
      setBanner({ tone: "error", text: "Please fix the highlighted fields, then save again." });
      const first = Object.keys(found)[0];
      requestAnimationFrame(() => document.getElementById(`f-${first.split(".")[0]}`)?.focus());
      return;
    }
    setErrors({});

    setBusy(true);
    const uploaded: string[] = [];
    try {
      // 2. Upload new photos and artwork.
      const imagePaths: Record<string, string> = {};
      const pending = v.images.filter((img) => !img.path);
      for (let n = 0; n < pending.length; n++) {
        setProgress(`Uploading photo ${n + 1} of ${pending.length}…`);
        const path = await uploadImage(BUCKETS.productImages, `products/${id}`, photoFiles[pending[n].key]);
        imagePaths[pending[n].key] = path;
        uploaded.push(path);
      }
      let artworkPath: string | null = null;
      if (artworkFile) {
        setProgress("Uploading preview artwork…");
        artworkPath = await uploadImage(BUCKETS.productImages, `artwork/${id}`, artworkFile, { maxEdge: 2400, quality: 0.92 });
        uploaded.push(artworkPath);
      }

      // 3. One atomic save of the product, sizes, photos and collections.
      setProgress("Saving…");
      const final = buildPayload(v, id, { images: imagePaths, artworkPath });
      const result = await saveProduct(final.payload);
      if (!result.ok) {
        await removeObjects(BUCKETS.productImages, uploaded).catch(() => {});
        setErrors(result.fieldErrors ?? {});
        setBanner({ tone: "error", text: result.error });
        return;
      }

      // 4. Original print files go to the private bucket and are registered.
      if (printQueue.length) {
        const infos = [];
        const failed: string[] = [];
        for (let n = 0; n < printQueue.length; n++) {
          setProgress(`Uploading print file ${n + 1} of ${printQueue.length}…`);
          try {
            infos.push(await uploadPrintFile(result.id, printQueue[n]));
          } catch {
            failed.push(printQueue[n].name);
          }
        }
        if (infos.length) {
          const attached = await attachPrintFiles(result.id, infos);
          if (!attached.ok) failed.push(...infos.map((i) => i.originalName));
        }
        if (failed.length) {
          setDirty(false);
          setBanner({ tone: "warn", text: `The product was saved, but these print files could not be uploaded: ${failed.join(", ")}. Open the product and add them again.` });
          router.replace(`/admin/products/${result.id}?saved=${Date.now()}`);
          return;
        }
      }

      setDirty(false);
      router.replace(`/admin/products/${result.id}?saved=${Date.now()}`);
    } catch (e) {
      await removeObjects(BUCKETS.productImages, uploaded).catch(() => {});
      setBanner({ tone: "error", text: e instanceof Error ? e.message : "Something went wrong while saving. Nothing was lost — please try again." });
    } finally {
      setBusy(false);
      setProgress(null);
    }
  }

  const e = (key: string) => errors[key];
  const toggleCollection = (id: string) =>
    update({ collectionIds: v.collectionIds.includes(id) ? v.collectionIds.filter((c) => c !== id) : [...v.collectionIds, id] });

  const bannerTone = { ok: "bg-gold/35", warn: "bg-gold/25", error: "bg-blush/30" };

  return (
    <form
      onSubmit={(ev) => {
        ev.preventDefault();
        void submit();
      }}
      noValidate
      className="space-y-6 pb-28"
    >
      {banner && (
        <div role={banner.tone === "error" ? "alert" : "status"} className={`rounded-2xl px-5 py-4 text-sm font-medium leading-relaxed ${bannerTone[banner.tone]}`}>
          {banner.text}
        </div>
      )}

      <Card title="The basics">
        <div className="grid gap-5 md:grid-cols-2">
          <Field id="f-name" label="Name" error={e("name")} className="md:col-span-2">
            <input
              id="f-name"
              value={v.name}
              maxLength={120}
              onChange={(ev) => {
                const name = ev.target.value;
                update({ name, ...(slugTouched ? {} : { slug: slugify(name) }) });
              }}
              aria-invalid={e("name") ? true : undefined}
              className={inputClass}
              placeholder="Desert Dusk"
              autoFocus={initial.isNew}
            />
          </Field>

          <Field id="f-slug" label="Web address" hint={`Appears in the link: /products/${v.slug || "your-product-name"}`} error={e("slug")}>
            <input
              id="f-slug"
              value={v.slug}
              maxLength={80}
              onChange={(ev) => {
                setSlugTouched(true);
                update({ slug: slugify(ev.target.value, 80) });
              }}
              aria-invalid={e("slug") ? true : undefined}
              className={`${inputClass} font-mono text-sm`}
              placeholder="desert-dusk"
            />
          </Field>

          <fieldset>
            <legend className="text-sm font-semibold">Type</legend>
            <div className="mt-1.5 flex gap-2">
              {(["poster", "sticker"] as ProductType[]).map((t) => (
                <label key={t} className="relative flex-1">
                  <input type="radio" name="type" value={t} checked={v.productType === t} onChange={() => update({ productType: t })} className="peer sr-only" />
                  <span className="flex h-11 cursor-pointer items-center justify-center rounded-xl border border-paper-line bg-paper text-sm font-semibold capitalize transition peer-checked:border-ink peer-checked:bg-ink peer-checked:text-paper peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sky-deep">
                    {t}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>

          <Field id="f-category" label="Category" hint={categories.length ? undefined : "No categories yet — create one under Categories."}>
            <select id="f-category" value={v.categoryId} onChange={(ev) => update({ categoryId: ev.target.value })} className={inputClass}>
              <option value="">No category</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </Field>

          <Field id="f-tagline" label="One-line description" error={e("tagline")}>
            <input id="f-tagline" value={v.tagline} maxLength={160} onChange={(ev) => update({ tagline: ev.target.value })} className={inputClass} placeholder="Warm light over quiet dunes." />
          </Field>

          <Field id="f-description" label="Description" error={e("description")} className="md:col-span-2">
            <textarea id="f-description" value={v.description} maxLength={4000} rows={5} onChange={(ev) => update({ description: ev.target.value })} className={textareaClass} />
          </Field>

          <Field id="f-name_ar" label="Name in Arabic (optional)" error={e("name_ar")}>
            <input id="f-name_ar" lang="ar" dir="rtl" value={v.nameAr} maxLength={120} onChange={(ev) => update({ nameAr: ev.target.value })} className={`${inputClass} font-arabic text-lg`} />
          </Field>
          <Field id="f-description_ar" label="Description in Arabic (optional)" error={e("description_ar")}>
            <textarea id="f-description_ar" lang="ar" dir="rtl" value={v.descriptionAr} maxLength={4000} rows={3} onChange={(ev) => update({ descriptionAr: ev.target.value })} className={`${textareaClass} font-arabic text-lg`} />
          </Field>
        </div>
      </Card>

      <Card
        title="Photos"
        description="What customers see in the shop. The first photo is the cover on product cards. Large photos are resized and converted to WebP in your browser before upload."
      >
        <PhotoManager
          images={v.images}
          max={MAX_PHOTOS}
          error={e("images")}
          onAdd={addPhotos}
          onRemove={removePhoto}
          onMove={movePhoto}
          onAlt={(key, alt) => update({ images: v.images.map((i) => (i.key === key ? { ...i, alt } : i)) })}
        />
      </Card>

      <Card
        title="Artwork for “Try it in your space”"
        description="The clean, flat artwork customers drop onto photos of their walls, laptops and phones. If you skip this, the first photo is used."
      >
        <ArtworkField url={artworkPreview ?? v.artworkUrl} pending={!!artworkFile} onPick={pickArtwork} onClear={clearArtwork} />
      </Card>

      <Card title="Sizes, materials & prices" description="Each row is one thing a customer can buy. Prices are in Moroccan dirhams (MAD).">
        <VariantEditor variants={v.variants} productType={v.productType} errors={errors} onChange={(variants) => update({ variants })} />
      </Card>

      <Card title="Organise">
        <div className="grid gap-6 md:grid-cols-2">
          <fieldset>
            <legend className="text-sm font-semibold">Collections</legend>
            {collections.length === 0 ? (
              <p className="mt-2 text-sm text-ink-muted">
                No collections yet. <Link href="/admin/collections" className="font-semibold underline underline-offset-4">Create one</Link>.
              </p>
            ) : (
              <ul className="mt-2 space-y-1">
                {collections.map((c) => (
                  <li key={c.id}>
                    <label className="flex cursor-pointer items-center gap-3 rounded-xl px-3 py-2 hover:bg-paper">
                      <input type="checkbox" checked={v.collectionIds.includes(c.id)} onChange={() => toggleCollection(c.id)} className="size-4 accent-ink" />
                      <span className="text-sm font-medium">{c.name}</span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </fieldset>

          <div className="space-y-4">
            <label className="flex cursor-pointer items-start gap-3 rounded-xl px-3 py-2 hover:bg-paper">
              <input type="checkbox" checked={v.isFeatured} onChange={(ev) => update({ isFeatured: ev.target.checked })} className="mt-1 size-4 accent-ink" />
              <span>
                <span className="block text-sm font-semibold">Featured</span>
                <span className="block text-xs leading-relaxed text-ink-muted">Shown in “Hand-picked for you” on the home page.</span>
              </span>
            </label>
            <label className="flex cursor-pointer items-start gap-3 rounded-xl px-3 py-2 hover:bg-paper">
              <input type="checkbox" checked={v.isCustomTemplate} onChange={(ev) => update({ isCustomTemplate: ev.target.checked })} className="mt-1 size-4 accent-ink" />
              <span>
                <span className="block text-sm font-semibold">Template for personalised prints</span>
                <span className="block text-xs leading-relaxed text-ink-muted">
                  Its sizes and prices are offered in “Create your own artwork”. It is not listed in the shop.
                </span>
              </span>
            </label>
            <Field id="f-sort" label="Display order" hint="Lower numbers appear first." error={e("sort_order")}>
              <input id="f-sort" inputMode="numeric" value={v.sortOrder} onChange={(ev) => update({ sortOrder: ev.target.value })} className={`${inputClass} max-w-32`} />
            </Field>
          </div>
        </div>
      </Card>

      <Card title="Original print files" description="Optional. Keep the production-ready files with the product so you never hunt for them.">
        <PrintFilesManager
          productSaved={!initial.isNew}
          files={v.printFiles}
          queue={printQueue}
          onQueue={(files) => {
            setPrintQueue((q) => [...q, ...files].slice(0, 20));
            setDirty(true);
          }}
          onUnqueue={(index) => setPrintQueue((q) => q.filter((_, i) => i !== index))}
          onDeleted={(fileId) => setV((prev) => ({ ...prev, printFiles: prev.printFiles.filter((f) => f.id !== fileId) }))}
        />
      </Card>

      <Card title="Search appearance" description="How this product looks on Google and when shared. Leave blank to use the name and one-line description.">
        <div className="grid gap-5">
          <Field id="f-seo_title" label="Title" error={e("seo_title")} hint={`${v.seoTitle.length}/70`}>
            <input id="f-seo_title" value={v.seoTitle} maxLength={70} onChange={(ev) => update({ seoTitle: ev.target.value })} className={inputClass} />
          </Field>
          <Field id="f-seo_description" label="Description" error={e("seo_description")} hint={`${v.seoDescription.length}/170`}>
            <textarea id="f-seo_description" value={v.seoDescription} maxLength={170} rows={2} onChange={(ev) => update({ seoDescription: ev.target.value })} className={textareaClass} />
          </Field>
        </div>
      </Card>

      {/* ---- sticky save bar ---- */}
      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-paper-line bg-paper-white/95 backdrop-blur lg:left-64">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <label className="flex cursor-pointer items-center gap-3">
            <span className="relative inline-flex h-7 w-12 shrink-0 items-center">
              <input type="checkbox" role="switch" checked={v.isPublished} onChange={(ev) => update({ isPublished: ev.target.checked })} className="peer sr-only" />
              <span className="absolute inset-0 rounded-full bg-paper-line transition peer-checked:bg-ink peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sky-deep" />
              <span className="absolute left-1 size-5 rounded-full bg-white shadow transition peer-checked:translate-x-5 peer-checked:bg-gold" />
            </span>
            <span className="text-sm">
              <strong className="font-semibold">{v.isPublished ? "Published" : "Draft"}</strong>
              <span className="hidden text-ink-muted sm:inline"> — {!v.isPublished ? "only you can see it" : v.isCustomTemplate ? "a template, not listed in the shop" : "visible in the shop"}</span>
            </span>
          </label>
          {errors.is_published && <span className="text-sm font-medium text-blush-deep">{errors.is_published}</span>}
          <div className="flex items-center gap-3">
            {progress && (
              <span role="status" className="text-sm text-ink-muted">
                {progress}
              </span>
            )}
            {!initial.isNew && v.isPublished && !v.isCustomTemplate && (
              <Link href={`/products/${v.slug}`} target="_blank" rel="noopener noreferrer" className="hidden text-sm font-semibold underline underline-offset-4 sm:inline">
                View in shop
              </Link>
            )}
            <Link href="/admin/products" className="rounded-full px-4 py-2.5 text-sm font-semibold hover:bg-ink/6">
              {dirty ? "Discard" : "Back"}
            </Link>
            <Button type="submit" size="md" disabled={busy}>
              {busy ? "Saving…" : initial.isNew ? "Create product" : "Save changes"}
            </Button>
          </div>
        </div>
      </div>
    </form>
  );
}
