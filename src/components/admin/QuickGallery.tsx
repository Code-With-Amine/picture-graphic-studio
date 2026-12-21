"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { listGallery, removeGeneratedGallery, saveGalleryImages } from "@/app/admin/_actions/gallery";
import { ProductGallery } from "@/components/shop/ProductGallery";
import type { ProductImage } from "@/lib/data/types";
import { createGalleryBackend } from "@/lib/gallery/backend";
import { renderGalleryPicture, type GalleryPicture, type GallerySource } from "@/lib/gallery/generate";
import { galleryAlt, galleryKindOf, galleryPlan, missingGalleryKinds } from "@/lib/gallery/kinds";
import { analyseSticker, fetchPhoto, posterSource, stickerSource, type StickerAnalysis } from "@/lib/gallery/quick";
import { createPrintWorker } from "@/lib/print/worker/client";
import type { FormImage } from "./product-form-types";
import { Card, Notice } from "./ui";

const btn = "inline-flex h-11 items-center rounded-full bg-ink px-6 text-sm font-semibold text-paper transition hover:bg-ink-soft disabled:pointer-events-none disabled:opacity-50";
const btn2 = "inline-flex h-10 items-center rounded-full border border-ink/15 bg-paper-white px-5 text-sm font-semibold transition hover:border-ink/35 hover:bg-white disabled:pointer-events-none disabled:opacity-50";

/**
 * One-click shop pictures for a product, made from the photo it already has: a framed poster, a close-up, and the
 * poster placed into the administrator's real scene photos on a wall and on a desk or shelf (or the die-cut sticker on a laptop, a phone and a notebook). Nothing is shown to
 * visitors until the administrator looks at the preview and saves.
 */
export function QuickGallery({ productId, name, kind, images, sizesMm, isPublished, autoRun }: { productId: string; name: string; kind: "poster" | "sticker"; images: FormImage[]; sizesMm: number[]; isPublished: boolean; autoRun: boolean }) {
  const router = useRouter();
  const worker = useMemo(() => createPrintWorker(), []);
  useEffect(() => () => worker.dispose(), [worker]);
  const backend = useMemo(() => createGalleryBackend(productId, { list: listGallery, save: saveGalleryImages, removeGenerated: removeGeneratedGallery }), [productId]);
  const plan = galleryPlan(kind);

  const photo = images.find((i) => i.path && !galleryKindOf(i.path) && !i.url.startsWith("blob:"));
  const generated = images.filter((i) => galleryKindOf(i.path));
  const missing = missingGalleryKinds(kind, images.map((i) => i.path));

  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [pics, setPics] = useState<GalleryPicture[]>([]);
  const [analysis, setAnalysis] = useState<StickerAnalysis | null>(null);
  const [urls, setUrls] = useState<string[]>([]);
  const photoBlob = useRef<Blob | null>(null);
  const saveAfter = useRef(false);
  const autoStarted = useRef(false);

  useEffect(() => {
    const made = pics.map((p) => URL.createObjectURL(p.blob));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- mirrors external resources (object URLs) that this effect owns
    setUrls(made);
    return () => made.forEach((u) => URL.revokeObjectURL(u));
  }, [pics]);

  async function renderAll(source: GallerySource) {
    const out: GalleryPicture[] = [];
    setPics([]);
    for (const p of plan) {
      setBusy(`Rendering “${p.label}”…`);
      await new Promise((r) => setTimeout(r, 20));
      out.push(await renderGalleryPicture(p.kind, source));
    }
    setPics(out);
    // pictures made automatically after the product was saved go straight to the shop gallery
    if (saveAfter.current) await saveNow(out);
  }

  async function saveNow(list: GalleryPicture[]) {
    setBusy("Saving the pictures to the shop…");
    await backend.save(list);
    if (photo?.path) localStorage.setItem(`gallery-source:${productId}`, photo.path);
    setDone(`The shop pictures were created and saved. ${isPublished ? "Visitors can see them now." : "Visitors will see them once the product is published."} Check them below; make them again if you want a different result.`);
    router.refresh();
  }

  async function start(auto = false) {
    saveAfter.current = auto;
    if (!photo) return;
    setError(null);
    setDone(null);
    setPics([]);
    setAnalysis(null);
    try {
      setBusy("Loading the product photo…");
      photoBlob.current = await fetchPhoto(photo.url);
      if (kind === "poster") {
        await renderAll(await posterSource(photoBlob.current, photo.path!));
      } else {
        setBusy("Looking for the sticker's outline…");
        const a = await analyseSticker(worker, photoBlob.current);
        if (a.cutout) await renderAll(await stickerSource(worker, a, "transparent", Math.min(...sizesMm, 70), photo.path!));
        else setAnalysis(a); // no transparent background: the administrator chooses
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function chooseSticker(choice: "background-removed" | "whole-image") {
    if (!analysis || !photo) return;
    setError(null);
    try {
      setBusy("Cutting the die-cut border…");
      await renderAll(await stickerSource(worker, analysis, choice, Math.min(...sizesMm, 70), photo.path!));
      setAnalysis(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function save() {
    setError(null);
    setBusy("Saving the pictures to the shop…");
    try {
      await saveNow(pics);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  // After a product is saved, its shop pictures are made and saved on their own when they are missing or when the
  // photo they were made from has been replaced.
  useEffect(() => {
    if (autoStarted.current || !photo?.path) return;
    const madeFrom = localStorage.getItem(`gallery-source:${productId}`);
    // missing pictures are always made; a replaced photo is noticed right after a save
    const photoChanged = autoRun && madeFrom !== null && madeFrom !== photo.path;
    if (missing.length === 0 && !photoChanged) return;
    autoStarted.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- starts the automatic job once, after a save
    void start(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // leaving the page while the pictures are still being made would lose them
  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  const preview: ProductImage[] = pics.map((p, i) => ({ id: `p-${p.kind}`, url: urls[i] ?? "", alt: galleryAlt(name, p.kind), generated: true })).filter((p) => p.url);

  return (
    <Card title="Shop pictures" description={kind === "poster" ? "Makes the framed poster, a close-up, and the poster hung in two real room photographs (a bedroom, a desk, a shelf or a sideboard). The photo itself is never changed." : "Makes the die-cut sticker picture and the laptop, phone and notebook pictures from this product's photo. The photo itself is never changed."}>
      <div className="space-y-4">
        {missing.length === 0 ? (
          <Notice tone="info">All {plan.length} generated pictures are in the shop gallery ({generated.length} saved). Make them again below if you changed the photo.</Notice>
        ) : (
          <Notice tone="warn">Visitors currently only see the plain photo. Missing: {missing.map((m) => m.label.toLowerCase()).join(", ")}.</Notice>
        )}
        {!photo && <Notice tone="warn">Add and save a product photo first. The pictures are made from it.</Notice>}
        {photo && (
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn} disabled={!!busy} onClick={() => void start(false)}>{pics.length ? "Make them again" : "Create the shop pictures"}</button>
          </div>
        )}
        {busy && <p role="status" className="rounded-2xl bg-sky/15 px-4 py-3 text-sm font-medium">{busy}</p>}
        {busy && (
          <div role="status" className="fixed bottom-24 right-5 z-50 max-w-xs rounded-2xl bg-ink px-4 py-3 text-sm text-paper shadow-float">
            <p className="font-semibold">Making the shop pictures</p>
            <p className="mt-0.5 text-paper/80">{busy} Keep this page open until it is done (about a minute).</p>
          </div>
        )}
        {error && <p role="alert" className="rounded-2xl bg-blush/30 px-4 py-3 text-sm font-medium">{error}</p>}
        {done && <p role="status" className="rounded-2xl bg-pearl-mint/60 px-4 py-3 text-sm font-medium">{done}</p>}

        {analysis && !busy && (
          <div className="space-y-3 rounded-2xl bg-paper-white p-4 ring-1 ring-ink/5">
            <p className="text-sm font-semibold">This sticker photo has no transparent background.</p>
            <p className="text-sm text-ink-muted">{analysis.recommendation === "good" ? "The background looks easy to remove." : "The background may be hard to remove cleanly: check the result in the preview."} Remove it to get a border that follows the shape, or keep the whole picture as a rounded rectangle.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btn} onClick={() => void chooseSticker("background-removed")}>Remove the background</button>
              <button type="button" className={btn2} onClick={() => void chooseSticker("whole-image")}>Keep the whole picture</button>
            </div>
          </div>
        )}

        {pics.length > 0 && !busy && (
          <section aria-label="Preview" className="rounded-2xl bg-paper-deep/50 p-4">
            <h3 className="text-sm font-semibold">Preview: what visitors will see</h3>
            <p className="mb-3 text-xs text-ink-muted">This is the real product gallery. Click the thumbnails or arrows. Nothing is saved yet.</p>
            <div className="max-w-sm"><ProductGallery images={preview} name={name} /></div>
            <button type="button" className={`${btn} mt-4`} disabled={!!busy} onClick={() => void save()}>Save to the shop</button>
          </section>
        )}
      </div>
    </Card>
  );
}
