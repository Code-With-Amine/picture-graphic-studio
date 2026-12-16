"use client";

import Image from "next/image";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { deleteTaxon, saveTaxon, type TaxonKind } from "@/app/admin/_actions/taxonomy";
import { Button } from "@/components/ui/button";
import { ImageIcon, TrashIcon, UploadIcon } from "@/components/ui/icons";
import { fieldErrors, taxonSchema } from "@/lib/admin/schemas";
import { IMAGE_ACCEPT, checkImageFile, removeObjects, uploadImage } from "@/lib/admin/upload";
import type { AdminTaxon } from "@/lib/admin/queries";
import { BUCKETS } from "@/lib/storage";
import { slugify } from "@/lib/slug";
import { StatusBadge, Card, Field, inputClass, textareaClass } from "./ui";

interface Draft {
  id: string; // "" while creating
  name: string;
  nameAr: string;
  slug: string;
  description: string;
  sortOrder: string;
  isActive: boolean;
  imagePath: string | null;
  imageUrl: string | null;
}

const blank = (): Draft => ({ id: "", name: "", nameAr: "", slug: "", description: "", sortOrder: "0", isActive: true, imagePath: null, imageUrl: null });

const fromItem = (t: AdminTaxon): Draft => ({
  id: t.id,
  name: t.name,
  nameAr: t.nameAr ?? "",
  slug: t.slug,
  description: t.description ?? "",
  sortOrder: String(t.sortOrder),
  isActive: t.isActive,
  imagePath: t.imagePath,
  imageUrl: t.imageUrl,
});

export function TaxonomyManager({ kind, items }: { kind: TaxonKind; items: AdminTaxon[] }) {
  const router = useRouter();
  const singular = kind === "categories" ? "category" : "collection";
  const [draft, setDraft] = useState<Draft>(blank());
  const [slugTouched, setSlugTouched] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [message, setMessage] = useState<{ tone: "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const formRef = useRef<HTMLFormElement>(null);

  const editing = draft.id !== "";
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  function reset() {
    if (preview) URL.revokeObjectURL(preview);
    setDraft(blank());
    setSlugTouched(false);
    setFile(null);
    setPreview(null);
    setErrors({});
  }

  function edit(item: AdminTaxon) {
    if (preview) URL.revokeObjectURL(preview);
    setDraft(fromItem(item));
    setSlugTouched(true);
    setFile(null);
    setPreview(null);
    setErrors({});
    setMessage(null);
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function submit() {
    if (busy) return;
    setMessage(null);
    const id = draft.id || crypto.randomUUID();
    const draftPayload = {
      id,
      slug: draft.slug,
      name: draft.name,
      name_ar: draft.nameAr,
      description: draft.description,
      image_path: draft.imagePath,
      sort_order: Number.parseInt(draft.sortOrder, 10) || 0,
      is_active: draft.isActive,
    };
    const parsed = taxonSchema.safeParse(draftPayload);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setBusy(true);
    let uploaded: string | null = null;
    try {
      let imagePath = draft.imagePath;
      if (file) {
        uploaded = await uploadImage(BUCKETS.brandAssets, `taxa/${kind}`, file, { maxEdge: 1600, quality: 0.85 });
        imagePath = uploaded;
      }
      const result = await saveTaxon(kind, { ...draftPayload, image_path: imagePath });
      if (!result.ok) {
        if (uploaded) await removeObjects(BUCKETS.brandAssets, [uploaded]).catch(() => {});
        setErrors(result.fieldErrors ?? {});
        setMessage({ tone: "error", text: result.error });
        return;
      }
      setMessage({ tone: "ok", text: `${draft.name} saved.` });
      reset();
      router.refresh();
    } catch (e) {
      if (uploaded) await removeObjects(BUCKETS.brandAssets, [uploaded]).catch(() => {});
      setMessage({ tone: "error", text: e instanceof Error ? e.message : "Could not save. Please try again." });
    } finally {
      setBusy(false);
    }
  }

  async function remove(item: AdminTaxon) {
    const warning =
      item.productCount > 0
        ? ` ${item.productCount} product${item.productCount === 1 ? " is" : "s are"} using it — ${kind === "categories" ? "they will have no category afterwards" : "they will simply leave the collection"}.`
        : "";
    if (!window.confirm(`Delete the ${singular} “${item.name}”?${warning}`)) return;
    setBusy(true);
    const result = await deleteTaxon(kind, item.id);
    setBusy(false);
    if (result.ok) {
      setMessage({ tone: "ok", text: `${item.name} deleted.` });
      if (draft.id === item.id) reset();
      router.refresh();
    } else setMessage({ tone: "error", text: result.error });
  }

  const shownImage = preview ?? draft.imageUrl;

  return (
    <div className="grid gap-6 lg:grid-cols-[1.3fr_1fr] lg:items-start">
      <div>
        {message && (
          <div role={message.tone === "error" ? "alert" : "status"} className={`mb-4 rounded-2xl px-5 py-3 text-sm font-medium ${message.tone === "ok" ? "bg-gold/35" : "bg-blush/30"}`}>
            {message.text}
          </div>
        )}
        {items.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-paper-line bg-paper-white/60 px-6 py-14 text-center">
            <p className="font-display text-xl font-bold">No {kind} yet</p>
            <p className="mt-2 text-sm text-ink-muted">Create your first {singular} with the form.</p>
          </div>
        ) : (
          <ul className="divide-y divide-paper-line rounded-3xl bg-paper-white ring-1 ring-ink/5">
            {items.map((t) => (
              <li key={t.id} className="flex items-center gap-4 p-4">
                <div className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-paper-deep ring-1 ring-ink/5">
                  {t.imageUrl ? <Image src={t.imageUrl} alt="" fill sizes="56px" quality={60} className="object-cover" /> : <span className="flex size-full items-center justify-center text-ink/30"><ImageIcon size={20} /></span>}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate font-semibold">
                    {t.name}
                    {t.nameAr && (
                      <span lang="ar" dir="rtl" className="ml-2 text-sm font-normal text-ink-muted">
                        {t.nameAr}
                      </span>
                    )}
                  </p>
                  <p className="truncate text-xs text-ink-muted">
                    /{t.slug} · {t.productCount} {t.productCount === 1 ? "product" : "products"}
                  </p>
                </div>
                {!t.isActive && <StatusBadge tone="draft">Hidden</StatusBadge>}
                <div className="flex shrink-0 gap-1">
                  <button type="button" onClick={() => edit(t)} className="rounded-full px-3 py-1.5 text-sm font-semibold hover:bg-ink/6">
                    Edit
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(t)}
                    disabled={busy}
                    className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-semibold text-ink-muted hover:bg-ink/6 hover:text-blush-deep disabled:opacity-50"
                    aria-label={`Delete ${t.name}`}
                  >
                    <TrashIcon size={15} />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <form
        ref={formRef}
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
        className="lg:sticky lg:top-6"
      >
        <Card title={editing ? `Edit ${singular}` : `New ${singular}`}>
          <div className="space-y-4">
            <Field id="t-name" label="Name" error={errors.name}>
              <input
                id="t-name"
                value={draft.name}
                maxLength={80}
                onChange={(e) => set({ name: e.target.value, ...(slugTouched ? {} : { slug: slugify(e.target.value) }) })}
                aria-invalid={errors.name ? true : undefined}
                className={inputClass}
              />
            </Field>
            <Field id="t-name_ar" label="Name in Arabic (optional)" error={errors.name_ar}>
              <input id="t-name_ar" lang="ar" dir="rtl" value={draft.nameAr} maxLength={80} onChange={(e) => set({ nameAr: e.target.value })} className={`${inputClass} font-arabic text-lg`} />
            </Field>
            <Field id="t-slug" label="Web address" error={errors.slug} hint={`/${kind === "categories" ? "products?category=" : "collections/"}${draft.slug || "…"}`}>
              <input
                id="t-slug"
                value={draft.slug}
                maxLength={80}
                onChange={(e) => {
                  setSlugTouched(true);
                  set({ slug: slugify(e.target.value) });
                }}
                aria-invalid={errors.slug ? true : undefined}
                className={`${inputClass} font-mono text-sm`}
              />
            </Field>
            <Field id="t-description" label="Description (optional)" error={errors.description}>
              <textarea id="t-description" value={draft.description} rows={3} maxLength={400} onChange={(e) => set({ description: e.target.value })} className={textareaClass} />
            </Field>

            <div>
              <p className="text-sm font-semibold">Cover image (optional)</p>
              <div className="mt-1.5 flex items-center gap-4">
                <div className="relative size-20 shrink-0 overflow-hidden rounded-xl bg-paper-deep ring-1 ring-ink/5">
                  {shownImage ? <Image src={shownImage} alt="" fill sizes="80px" unoptimized={shownImage.startsWith("blob:")} className="object-cover" /> : <span className="flex size-full items-center justify-center text-ink/30"><ImageIcon size={24} /></span>}
                </div>
                <div className="space-y-2">
                  <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-full border border-paper-line px-4 text-sm font-semibold hover:border-ink">
                    <UploadIcon size={16} /> {shownImage ? "Replace" : "Choose image"}
                    <input
                      type="file"
                      accept={IMAGE_ACCEPT}
                      className="sr-only"
                      onChange={(e) => {
                        const picked = e.target.files?.[0];
                        e.target.value = "";
                        if (!picked) return;
                        const problem = checkImageFile(picked);
                        if (problem) return setMessage({ tone: "error", text: problem });
                        if (preview) URL.revokeObjectURL(preview);
                        setFile(picked);
                        setPreview(URL.createObjectURL(picked));
                      }}
                    />
                  </label>
                  {shownImage && (
                    <button
                      type="button"
                      onClick={() => {
                        if (preview) URL.revokeObjectURL(preview);
                        setFile(null);
                        setPreview(null);
                        set({ imagePath: null, imageUrl: null });
                      }}
                      className="block text-sm font-semibold text-ink-muted hover:text-blush-deep"
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="flex items-end gap-4">
              <Field id="t-sort" label="Order" error={errors.sort_order}>
                <input id="t-sort" inputMode="numeric" value={draft.sortOrder} onChange={(e) => set({ sortOrder: e.target.value })} className={`${inputClass} w-24`} />
              </Field>
              <label className="mb-2.5 flex cursor-pointer items-center gap-2.5 text-sm font-medium">
                <input type="checkbox" checked={draft.isActive} onChange={(e) => set({ isActive: e.target.checked })} className="size-4 accent-ink" />
                Visible in the shop
              </label>
            </div>
          </div>

          <div className="mt-6 flex gap-2">
            <Button type="submit" disabled={busy}>
              {busy ? "Saving…" : editing ? "Save changes" : `Add ${singular}`}
            </Button>
            {(editing || draft.name) && (
              <Button type="button" variant="ghost" onClick={reset} disabled={busy}>
                Cancel
              </Button>
            )}
          </div>
        </Card>
      </form>
    </div>
  );
}
