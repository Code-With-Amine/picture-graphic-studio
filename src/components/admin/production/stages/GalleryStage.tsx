"use client";

import { useEffect, useMemo, useState } from "react";
import { Card, Notice } from "@/components/admin/ui";
import { ProductGallery } from "@/components/shop/ProductGallery";
import type { FrameColor } from "@/lib/gallery/frame";
import { renderGalleryPicture, type GallerySource } from "@/lib/gallery/generate";
import { loadPosterScenes } from "@/lib/gallery/scene-library";
import { galleryAlt, galleryPath, galleryPlan, missingGalleryKinds, orderGallery, type GalleryKind } from "@/lib/gallery/kinds";
import { hashString } from "@/lib/gallery/kit";
import { posterArtCanvas } from "@/lib/gallery/source";
import { stickerDecal } from "@/lib/print/mockup/decal";
import { DEFAULT_STICKER_CONFIG } from "@/lib/print/types";
import type { ProductImage } from "@/lib/data/types";
import { FileKindTag, Progress, StageFooter, Toggle, secondaryBtn } from "../shared";
import type { GalleryDraft, WizardCtx } from "../wizard";

const FRAME_CHOICES: Array<[FrameColor, string]> = [["black", "Black"], ["white", "White"], ["oak", "Oak"]];

/** Object URLs for a list of pictures; revoked when the list changes or the stage closes. */
function useBlobUrls(blobs: Blob[]): string[] {
  const [urls, setUrls] = useState<string[]>([]);
  useEffect(() => {
    const made = blobs.map((b) => URL.createObjectURL(b));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mirrors external resources (object URLs) that this effect owns
    setUrls(made);
    return () => made.forEach((u) => URL.revokeObjectURL(u));
  }, [blobs]);
  return urls;
}

export function GalleryStage({ ctx }: { ctx: WizardCtx }) {
  const { work, row } = ctx;
  const plan = useMemo(() => galleryPlan(ctx.kind), [ctx.kind]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const drafts = work.gallery;
  const blobs = useMemo(() => drafts.map((d) => d.blob), [drafts]);
  const urls = useBlobUrls(blobs);
  const urlOf = (kind: GalleryKind) => {
    const i = drafts.findIndex((d) => d.kind === kind);
    return i >= 0 ? urls[i] ?? null : null;
  };
  const ready = ctx.kind === "sticker" ? !!work.prep : !!work.posterRaster;
  const seed = hashString(row.prepared_sha256 ?? row.original_sha256 ?? ctx.productId);

  async function source(): Promise<GallerySource> {
    if (ctx.kind === "sticker") {
      const sticker = ctx.config.sticker ?? DEFAULT_STICKER_CONFIG;
      return { product: "sticker", decal: stickerDecal({ artwork: work.prep!.artwork, outlines: work.prep!.outlines, borderColor: sticker.borderColor }), seed };
    }
    const scenes = await loadPosterScenes(seed);
    return { product: "poster", art: posterArtCanvas(work.posterRaster!), seed, frameColor: work.frameColor, scenes };
  }

  async function generate(kinds: GalleryKind[]) {
    setError(null);
    setSaved(null);
    try {
      const src = await source();
      let next: GalleryDraft[] = [...ctx.work.gallery];
      for (const kind of kinds) {
        setBusy(`Rendering “${plan.find((p) => p.kind === kind)!.label}”…`);
        await new Promise((r) => setTimeout(r, 30));
        const pic = await renderGalleryPicture(kind, src);
        const prev = next.find((d) => d.kind === kind);
        next = [...next.filter((d) => d.kind !== kind), { ...pic, keep: prev?.keep ?? true }];
        ctx.setWork({ gallery: next, galleryStale: false });
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function saveAll() {
    if (!ctx.gallery) return;
    setError(null);
    setSaved(null);
    const keep = drafts.filter((d) => d.keep);
    if (!keep.length) {
      setError("Tick at least one picture to save.");
      return;
    }
    setBusy("Saving the pictures to the shop…");
    try {
      const rows = await ctx.gallery.save(keep);
      ctx.setGalleryRows(rows);
      ctx.setWork({ galleryStale: false });
      setSaved(`${keep.length} picture${keep.length === 1 ? "" : "s"} saved to the shop gallery. ${ctx.isPublished ? "Visitors can see them now." : "Visitors see them as soon as the product is published."}`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function removeAll() {
    if (!ctx.gallery) return;
    setError(null);
    setBusy("Removing the generated pictures…");
    try {
      ctx.setGalleryRows(await ctx.gallery.removeGenerated());
      ctx.setWork({ gallery: [] });
      setConfirmRemove(false);
      setSaved("The generated pictures were removed from the shop. The pictures you uploaded yourself are untouched.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const keep = (kind: GalleryKind, value: boolean) => ctx.setWork((w) => ({ gallery: w.gallery.map((d) => (d.kind === kind ? { ...d, keep: value } : d)) }));

  // what the product page will show once the kept pictures are saved: the same component visitors get
  const preview: ProductImage[] = useMemo(() => {
    const pending = drafts.flatMap((d, i) => (d.keep && urls[i] ? [{ id: `pending-${d.kind}`, url: urls[i], alt: galleryAlt(ctx.productName, d.kind), generated: true, path: galleryPath(ctx.productId, d.kind, d.sha256), sort_order: 0 }] : []));
    const replaced = new Set(pending.map((p) => p.id.replace("pending-", "")));
    const rest = ctx.galleryRows.filter((r) => !(r.kind && replaced.has(r.kind))).map((r) => ({ id: r.id, url: r.url, alt: r.alt || ctx.productName, generated: !!r.kind, path: r.path, sort_order: r.sortOrder }));
    return orderGallery(ctx.kind, [...pending, ...rest]).map(({ id, url, alt, generated }) => ({ id, url, alt, generated }));
  }, [drafts, urls, ctx.galleryRows, ctx.kind, ctx.productId, ctx.productName]);

  if (!ready) return <Notice tone="warn">Prepare the artwork first.</Notice>;
  const missing = missingGalleryKinds(ctx.kind, ctx.galleryRows.map((r) => r.path));
  const savedKind = (kind: GalleryKind) => ctx.galleryRows.find((r) => r.kind === kind);
  const isSaved = (d: GalleryDraft) => ctx.galleryRows.some((r) => r.path === galleryPath(ctx.productId, d.kind, d.sha256));

  return (
    <Card title="Product gallery" description="The pictures visitors see on the product page, made from your artwork. The artwork is never changed, cropped or redrawn: it is placed into each scene exactly as it is.">
      <div className="space-y-6">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-ink-muted">
          <span className="flex items-center gap-2"><FileKindTag kind="original" /> your upload, kept private</span>
          <span className="flex items-center gap-2"><FileKindTag kind="mockup" /> generated pictures, shown in the shop</span>
          <span className="flex items-center gap-2"><FileKindTag kind="prepared" /> print-ready artwork, never shown or changed here</span>
        </div>

        {work.galleryStale && ctx.galleryRows.some((r) => r.kind) && <Notice tone="warn">The artwork changed after the gallery was saved. Generate and save it again so the pictures match.</Notice>}
        {ctx.kind === "poster" && ctx.config.poster?.frame.enabled && !ctx.config.poster.frame.printed && <Notice tone="info">The framed pictures show a mockup frame only. It is not printed: the print file has no frame.</Notice>}
        {!ctx.gallery && <Notice tone="warn">Saving to the shop is not available on this page.</Notice>}
        {missing.length === 0 ? (
          <Notice tone="info">The shop gallery is complete: {plan.length} generated pictures are saved.</Notice>
        ) : (
          <Notice tone="warn">Not in the shop gallery yet: {missing.map((m) => m.label.toLowerCase()).join(", ")}.</Notice>
        )}

        {ctx.kind === "poster" && (
          <fieldset>
            <legend className="text-sm font-semibold">Frame in the pictures (presentation only)</legend>
            <div className="mt-1.5 flex flex-wrap gap-1.5">
              {FRAME_CHOICES.map(([id, label]) => (
                <button key={id} type="button" aria-pressed={work.frameColor === id} onClick={() => ctx.setWork({ frameColor: id })} className={`rounded-full border px-3 py-1.5 text-xs font-semibold transition ${work.frameColor === id ? "border-ink bg-ink text-paper" : "border-paper-line bg-paper-white hover:border-ink/40"}`}>{label}</button>
              ))}
            </div>
            <p className="mt-1 text-xs text-ink-muted">Black matches the reference. Regenerate the pictures after changing it.</p>
          </fieldset>
        )}

        <div className="flex flex-wrap gap-2">
          <button type="button" className="inline-flex h-10 items-center rounded-full bg-ink px-5 text-sm font-semibold text-paper transition hover:bg-ink-soft disabled:opacity-50" disabled={!!busy} onClick={() => void generate(plan.map((p) => p.kind))}>
            {drafts.length ? "Regenerate all" : `Generate all ${plan.length} pictures`}
          </button>
        </div>
        <Progress message={busy} error={error} />

        <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {plan.map((p) => {
            const d = drafts.find((x) => x.kind === p.kind);
            const url = urlOf(p.kind) ?? savedKind(p.kind)?.url ?? null;
            const state = d ? (isSaved(d) ? "In the shop" : "Not saved yet") : savedKind(p.kind) ? "In the shop" : "Not generated";
            return (
              <li key={p.kind} className="space-y-2 rounded-2xl bg-paper-white p-3 ring-1 ring-ink/5">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-semibold">{p.label}</h3>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${state === "In the shop" ? "bg-pearl-mint text-ink" : state === "Not saved yet" ? "bg-gold-soft text-gold-deep" : "bg-paper-deep text-ink-muted"}`}>{state}</span>
                </div>
                {url ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={url} alt={galleryAlt(ctx.productName, p.kind)} width={400} height={500} className="aspect-[4/5] w-full rounded-xl object-cover" />
                ) : (
                  <div className="grid aspect-[4/5] place-items-center rounded-xl bg-paper-deep text-sm text-ink-muted">Not generated yet</div>
                )}
                {d?.note && <p className="text-xs text-ink-muted">{d.note}</p>}
                {d && <Toggle id={`keep-${p.kind}`} label="Include in the gallery" checked={d.keep} onChange={(v) => keep(p.kind, v)} />}
                <button type="button" className={secondaryBtn} disabled={!!busy} onClick={() => void generate([p.kind])}>{d ? "Regenerate" : "Generate"}</button>
              </li>
            );
          })}
        </ul>

        {preview.length > 0 && (
          <section aria-label="Preview of the product page gallery" className="rounded-2xl bg-paper-deep/50 p-4">
            <h3 className="text-sm font-semibold">Preview: what visitors will see</h3>
            <p className="mb-3 text-xs text-ink-muted">The same gallery as the product page: the main picture, the thumbnails and the arrows all work here.</p>
            <div className="max-w-sm">
              <ProductGallery images={preview} name={ctx.productName} />
            </div>
          </section>
        )}

        {saved && <p role="status" className="rounded-2xl bg-pearl-mint/60 px-4 py-3 text-sm font-medium">{saved}</p>}
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className="inline-flex h-11 items-center rounded-full bg-ink px-6 text-sm font-semibold text-paper transition hover:bg-ink-soft disabled:pointer-events-none disabled:opacity-50" disabled={!!busy || !ctx.gallery || !drafts.some((d) => d.keep)} onClick={() => void saveAll()}>
            Save to the shop gallery
          </button>
          {ctx.galleryRows.some((r) => r.kind) && !confirmRemove && <button type="button" className={secondaryBtn} disabled={!!busy} onClick={() => setConfirmRemove(true)}>Remove generated pictures</button>}
          {confirmRemove && (
            <>
              <button type="button" className="inline-flex h-10 items-center rounded-full bg-blush-deep px-5 text-sm font-semibold text-white transition hover:opacity-90 disabled:opacity-50" disabled={!!busy} onClick={() => void removeAll()}>Yes, remove them from the shop</button>
              <button type="button" className={secondaryBtn} onClick={() => setConfirmRemove(false)}>Keep them</button>
            </>
          )}
        </div>
      </div>
      <StageFooter onBack={() => ctx.go("vectorize")} onNext={() => ctx.go("review")} nextLabel="Continue to review" busy={!!busy} />
    </Card>
  );
}
