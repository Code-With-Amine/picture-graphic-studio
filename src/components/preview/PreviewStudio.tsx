"use client";

import Link from "next/link";
import { useCallback, useEffect, useId, useMemo, useReducer, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { DownloadIcon, RedoIcon, UndoIcon, UploadIcon } from "@/components/ui/icons";
import { useCart } from "@/lib/cart/store";
import type { NewCartLine } from "@/lib/cart/types";
import { uploadCustomerImage } from "@/lib/customer-previews";
import type { PreviewProduct } from "@/lib/data/types";
import { formatMAD } from "@/lib/money";
import { detectObjects, detectWallSpace } from "@/lib/preview/detect";
import {
  degToRad,
  dist,
  quadWidth,
  rectifyQuad,
  rotateQuad,
  scaleQuad,
  setQuadRotation,
  setQuadWidth,
  translateQuad,
  type Quad,
} from "@/lib/preview/geometry";
import { PHOTO_ACCEPT, decodePhoto, downloadBlob, loadImage, sampleImage } from "@/lib/preview/images";
import { blurGrid, estimateLightDirection, gridFromRGBA, type LightGrid } from "@/lib/preview/lighting";
import { renderToBlob, type RenderInput, type RenderItem } from "@/lib/preview/render";
import { MAX_ITEMS, canRedo, canUndo, initialState, newId, sceneReducer, selectedItem, type SceneItem, type SceneSettings } from "@/lib/preview/scene";
import { autoPlace, placeInQuad, suggestFreeSpots, type Detection, type Surface } from "@/lib/preview/surfaces";
import { useArtworks } from "@/lib/preview/useArtworks";
import { ItemPanel, ProductPicker, ScenePanel, SurfacesPanel } from "./StudioPanels";
import { StageView, type Measure } from "./StageView";
import type { Photo } from "./types";

type Tab = "products" | "item" | "room" | "places";
type ObjectStatus = "idle" | "working" | "done" | "error";

interface Props {
  products: readonly PreviewProduct[];
  /** From `/preview?product=…&variant=…` — placed as soon as a photo is added. */
  initialProductId: string | null;
  initialVariantId: string | null;
}

const fileBaseName = (name: string) => name.replace(/\.[a-z0-9]+$/i, "").slice(0, 60) || "My image";

/** The cart line for a catalogue item (its chosen size and material), or null for the customer's own images. */
function toCartLine(item: SceneItem, products: ReadonlyMap<string, PreviewProduct>): NewCartLine | null {
  const product = item.productId ? products.get(item.productId) : undefined;
  const variant = product?.variants.find((v) => v.id === item.variantId) ?? product?.variants[0];
  if (!product || !variant) return null;
  return {
    productId: product.id,
    slug: product.slug,
    name: product.name,
    variantId: variant.id,
    sizeLabel: variant.sizeLabel,
    material: variant.material,
    unitPriceCents: variant.priceCents,
    imageUrl: product.imageUrl,
    quantity: 1,
  };
}

export default function PreviewStudio({ products, initialProductId, initialVariantId }: Props) {
  const { dispatch: cartDispatch } = useCart();
  const productIndex = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);

  // ---- the photo and what we learned from it --------------------------------
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [grid, setGrid] = useState<LightGrid | null>(null);
  const [autoLight, setAutoLight] = useState({ angleDeg: -135, strength: 0 });
  const [detection, setDetection] = useState<Detection | null>(null);
  const analysis = useRef<ImageData | null>(null);
  const photoToken = useRef(0);
  const [objectStatus, setObjectStatus] = useState<ObjectStatus>("idle");
  const [objectMessage, setObjectMessage] = useState<string | null>(null);

  // ---- the scene -------------------------------------------------------------
  const [state, dispatch] = useReducer(sceneReducer, undefined, () => initialState());
  const { scene } = state;
  const selected = selectedItem(scene);
  const customUrls = useRef<string[]>([]);
  const [pending, setPending] = useState<{ productId: string; variantId: string | null } | null>(
    initialProductId && products.some((p) => p.id === initialProductId) ? { productId: initialProductId, variantId: initialVariantId } : null,
  );

  const artworkKeys = useMemo(() => scene.items.map((i) => i.artworkKey), [scene.items]);
  const { images, failed, register } = useArtworks(artworkKeys);

  // ---- ui --------------------------------------------------------------------
  const [tab, setTab] = useState<Tab>("products");
  const [perspective, setPerspective] = useState(false);
  const [showSurfaces, setShowSurfaces] = useState(false);
  const [measure, setMeasure] = useState<Measure | null>(null);
  const [notice, setNotice] = useState<{ tone: "info" | "ok" | "error"; text: string } | null>(null);
  const [busy, setBusy] = useState<"saving" | "sharing" | null>(null);
  const [share, setShare] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const helpId = useId();
  const photoInputId = useId();
  const cameraInputId = useId();

  const say = useCallback((text: string, tone: "info" | "ok" | "error" = "info") => setNotice({ tone, text }), []);
  useEffect(() => {
    if (!notice || notice.tone === "error") return;
    const t = window.setTimeout(() => setNotice(null), 6500);
    return () => window.clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    const urls = customUrls.current;
    return () => urls.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  // ---------------------------------------------------------------------------
  // Photo
  // ---------------------------------------------------------------------------

  // ---------------------------------------------------------------------------
  // Adding things
  // ---------------------------------------------------------------------------

  /** Where new items go. Normally the current photo; `loadPhoto` passes the brand-new one before state has caught up. */
  const addProduct = useCallback(
    async (product: PreviewProduct, variantId: string | null = null, target?: { photo: Photo; detection: Detection | null }) => {
      const at = target ?? (photo ? { photo, detection } : null);
      if (!at) {
        setPending({ productId: product.id, variantId });
        say(`Add a photo of your space and “${product.name}” will be placed on it.`);
        return;
      }
      if (!target && scene.items.length >= MAX_ITEMS) return say(`You can place up to ${MAX_ITEMS} items on one photo. Remove one first.`, "error");
      try {
        const img = await loadImage(product.artworkUrl);
        register(product.artworkUrl, img);
        const aspect = img.naturalWidth / img.naturalHeight;
        const variant = product.variants.find((v) => v.id === variantId) ?? product.variants[0];
        const taken = target ? [] : scene.items.filter((i) => !i.hidden).map((i) => i.quad);
        dispatch({
          type: "add",
          item: {
            id: newId(),
            type: product.productType,
            productId: product.id,
            variantId: variant.id,
            label: product.name,
            artworkKey: product.artworkUrl,
            aspect,
            quad: autoPlace(at.detection, { type: product.productType, aspect, taken, photo: at.photo }),
            hidden: false,
          },
        });
        setTab("item");
        say(`${product.name} placed. Drag it, or use the handles, to fine-tune.`, "ok");
      } catch {
        say(`We couldn't load the artwork for “${product.name}”.`, "error");
      }
    },
    [photo, detection, scene.items, register, say],
  );

  const addCustom = useCallback(
    async (file: File) => {
      if (!photo) return say("Add a photo of your space first, then your own image.", "error");
      if (scene.items.length >= MAX_ITEMS) return say(`You can place up to ${MAX_ITEMS} items on one photo.`, "error");
      if (!/^image\/(png|jpeg|webp)$/.test(file.type)) return say("Please choose a PNG, JPEG or WebP image.", "error");
      if (file.size > 25 * 1024 * 1024) return say("That image is larger than 25 MB.", "error");
      const url = URL.createObjectURL(file);
      try {
        const img = await loadImage(url);
        customUrls.current.push(url);
        register(url, img);
        const aspect = img.naturalWidth / img.naturalHeight;
        const taken = scene.items.filter((i) => !i.hidden).map((i) => i.quad);
        dispatch({
          type: "add",
          item: {
            id: newId(),
            type: "poster",
            productId: null,
            variantId: null,
            label: fileBaseName(file.name),
            artworkKey: url,
            aspect,
            quad: autoPlace(detection, { type: "poster", aspect, taken, photo }),
            hidden: false,
          },
        });
        setTab("item");
        say("Your image is in place. Switch it to “Stuck flat” if it's a sticker.", "ok");
      } catch {
        URL.revokeObjectURL(url);
        say("We couldn't open that image.", "error");
      }
    },
    [photo, detection, scene.items, register, say],
  );

  // ---------------------------------------------------------------------------
  // Photo
  // ---------------------------------------------------------------------------

  const loadPhoto = useCallback(
    async (file: File) => {
      if (scene.items.length > 0 && !window.confirm("Use a different photo? The items you've placed will be removed.")) return;
      setPhotoError(null);
      const token = ++photoToken.current;
      try {
        const decoded = await decodePhoto(file);
        if (token !== photoToken.current) return;
        const next: Photo = { id: newId(), ...decoded };

        const sample = sampleImage(next.canvas, 96);
        const raw = gridFromRGBA(sample.data, sample.width, sample.height);
        setGrid(blurGrid(raw, 3));
        setAutoLight(estimateLightDirection(raw));

        const found = detectWallSpace(next);
        analysis.current = found.analysis;
        setDetection(found.detection);
        setObjectStatus("idle");
        setObjectMessage(null);
        setShowSurfaces(false);
        setMeasure(null);
        dispatch({ type: "reset", keepSettings: true });
        setPhoto(next);

        // A product chosen before the photo (or via the product page's button) is placed straight away.
        const wanted = pending ? productIndex.get(pending.productId) : undefined;
        if (wanted && pending) {
          setPending(null);
          void addProduct(wanted, pending.variantId, { photo: next, detection: found.detection });
        } else {
          say("Photo ready. Pick a product and it will be placed on your wall.", "ok");
        }
      } catch (e) {
        if (token === photoToken.current) setPhotoError(e instanceof Error ? e.message : "We couldn't open that photo.");
      }
    },
    [scene.items.length, pending, productIndex, addProduct, say],
  );

  const onPhotoInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void loadPhoto(file);
  };

  // ---------------------------------------------------------------------------
  // Editing the selected item
  // ---------------------------------------------------------------------------

  const gesture = useCallback((phase: "start" | "end") => dispatch({ type: phase === "start" ? "gestureStart" : "gestureEnd" }), []);
  const setQuad = useCallback((id: string, quad: Quad) => dispatch({ type: "setQuad", id, quad }), []);
  const updateSettings = (patch: Partial<SceneSettings>) => dispatch({ type: "settings", patch });
  const product = selected?.productId ? productIndex.get(selected.productId) : undefined;
  const itemIndex = selected ? scene.items.findIndex((i) => i.id === selected.id) : -1;

  const applyToSelected = (fn: (item: SceneItem) => Quad) => {
    if (selected) setQuad(selected.id, fn(selected));
  };

  const changeVariant = (variantId: string) => {
    if (!selected) return;
    const variant = product?.variants.find((v) => v.id === variantId);
    const width = scene.settings.pxPerMm && variant?.widthMm ? variant.widthMm * scene.settings.pxPerMm : null;
    gesture("start");
    dispatch({ type: "patchItem", id: selected.id, patch: { variantId } });
    if (width) setQuad(selected.id, setQuadWidth(selected.quad, width));
    gesture("end");
  };

  const showRealSize = () => {
    if (!selected || !scene.settings.pxPerMm) return;
    const variant = product?.variants.find((v) => v.id === selected.variantId);
    if (variant?.widthMm) setQuad(selected.id, setQuadWidth(selected.quad, variant.widthMm * scene.settings.pxPerMm));
  };

  const duplicate = useCallback(() => {
    if (scene.selectedId) dispatch({ type: "duplicate", id: scene.selectedId, newId: newId() });
  }, [scene.selectedId]);

  const remove = useCallback(() => {
    if (scene.selectedId) dispatch({ type: "remove", id: scene.selectedId });
  }, [scene.selectedId]);

  const placeOnSurface = useCallback(
    (surface: Surface) => {
      if (!selected) return say("Pick an item first, then choose where to put it.", "error");
      const fill = surface.kind === "free" ? 0.96 : selected.type === "sticker" ? 0.55 : 0.8;
      setQuad(selected.id, placeInQuad(surface.quad, selected.aspect, fill));
      say(`Moved ${selected.label} onto ${surface.label.toLowerCase()}.`, "ok");
    },
    [selected, setQuad, say],
  );

  const findObjects = useCallback(async () => {
    const image = analysis.current;
    if (!detection || !image) return;
    const token = photoToken.current;
    setObjectStatus("working");
    setObjectMessage(null);
    try {
      const next = await detectObjects(detection, image);
      if (token !== photoToken.current) return;
      setDetection(next);
      setObjectStatus("done");
      setShowSurfaces(true);
    } catch (e) {
      if (token !== photoToken.current) return;
      setObjectStatus("error");
      setObjectMessage(e instanceof Error ? e.message : "The surface finder isn't available right now.");
    }
  }, [detection]);

  // ---------------------------------------------------------------------------
  // Keyboard
  // ---------------------------------------------------------------------------

  const keyGesture = useRef<{ active: boolean; timer: number | null }>({ active: false, timer: null });
  useEffect(() => {
    const gestureRef = keyGesture.current;
    const nudge = (apply: () => void) => {
      if (!gestureRef.active) {
        gestureRef.active = true;
        dispatch({ type: "gestureStart" });
      }
      apply();
      if (gestureRef.timer) window.clearTimeout(gestureRef.timer);
      gestureRef.timer = window.setTimeout(() => {
        gestureRef.active = false;
        dispatch({ type: "gestureEnd" });
      }, 450);
    };

    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      if (el && (el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName))) return;
      const mod = e.ctrlKey || e.metaKey;
      const key = e.key.toLowerCase();

      if (mod && key === "z") {
        e.preventDefault();
        dispatch({ type: e.shiftKey ? "redo" : "undo" });
        return;
      }
      if (mod && key === "y") {
        e.preventDefault();
        dispatch({ type: "redo" });
        return;
      }
      if (!photo || !selected) return;
      if (mod && key === "d") {
        e.preventDefault();
        duplicate();
        return;
      }
      if (key === "delete" || key === "backspace") {
        e.preventDefault();
        remove();
        return;
      }
      if (key === "escape") return dispatch({ type: "select", id: null });

      const step = Math.max(1, photo.width * 0.002) * (e.shiftKey ? 10 : 1);
      const move = (dx: number, dy: number) => {
        e.preventDefault();
        nudge(() => setQuad(selected.id, translateQuad(selected.quad, dx, dy)));
      };
      if (key === "arrowleft") return move(-step, 0);
      if (key === "arrowright") return move(step, 0);
      if (key === "arrowup") return move(0, -step);
      if (key === "arrowdown") return move(0, step);
      if (key === "+" || key === "=") {
        e.preventDefault();
        return nudge(() => setQuad(selected.id, scaleQuad(selected.quad, 1.04)));
      }
      if (key === "-" || key === "_") {
        e.preventDefault();
        return nudge(() => quadWidth(selected.quad) > 14 && setQuad(selected.id, scaleQuad(selected.quad, 1 / 1.04)));
      }
      if (key === "[" || key === "]") {
        e.preventDefault();
        nudge(() => setQuad(selected.id, rotateQuad(selected.quad, degToRad(key === "]" ? 2 : -2))));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      if (gestureRef.timer) window.clearTimeout(gestureRef.timer);
    };
  }, [photo, selected, duplicate, remove, setQuad]);

  // ---------------------------------------------------------------------------
  // Output: draw, save, cart
  // ---------------------------------------------------------------------------

  const renderInput = useMemo<RenderInput | null>(() => {
    if (!photo) return null;
    const items: RenderItem[] = [];
    for (const item of scene.items) {
      const image = images.get(item.artworkKey);
      if (item.hidden || !image) continue;
      items.push({ quad: item.quad, image, type: item.type });
    }
    return {
      photo: photo.canvas,
      photoWidth: photo.width,
      photoHeight: photo.height,
      items,
      settings: {
        lighting: scene.settings.lighting,
        shadow: scene.settings.shadow,
        realism: scene.settings.realism,
        lightAngleDeg: scene.settings.lightAngleDeg ?? autoLight.angleDeg,
      },
      lightGrid: grid,
    };
  }, [photo, scene.items, scene.settings, images, grid, autoLight.angleDeg]);

  const savePicture = async () => {
    if (!renderInput || busy) return;
    setBusy("saving");
    try {
      downloadBlob(await renderToBlob(renderInput, { maxEdge: 3200 }), "streamsphere-my-space.jpg");
      say("Saved to your device.", "ok");
    } catch (e) {
      say(e instanceof Error ? e.message : "We couldn't save the picture.", "error");
    } finally {
      setBusy(null);
    }
  };

  /**
   * Puts lines in the cart. If the customer ticked "share my room picture", the composite is first
   * uploaded (insert-only bucket, unguessable link) so the link can ride along in the WhatsApp message.
   * A failed upload never blocks the order: the items are added and the customer is told.
   */
  const addLines = async (lines: NewCartLine[]) => {
    if (busy || lines.length === 0) return;
    let previewUrl: string | null = null;
    let warning: string | null = null;
    if (share && renderInput) {
      setBusy("sharing");
      try {
        previewUrl = await uploadCustomerImage(await renderToBlob(renderInput, { maxEdge: 1600, quality: 0.82 }), "room");
      } catch (e) {
        warning = e instanceof Error ? e.message : "We couldn't share the picture.";
      } finally {
        setBusy(null);
      }
    }
    for (const line of lines) cartDispatch({ type: "add", line: previewUrl ? { ...line, previewUrl } : line });
    const what = lines.length === 1 ? `${lines[0].name} (${lines[0].sizeLabel})` : `${lines.length} items`;
    if (warning) say(`${what} added to your cart, but without your room picture. ${warning}`, "error");
    else say(`${what} added to your cart${previewUrl ? ", with your room picture" : ""}.`, "ok");
  };

  const addToCart = (item: SceneItem) => {
    const line = toCartLine(item, productIndex);
    if (line) void addLines([line]);
  };

  // What "Order these" covers: every visible catalogue item, with repeats of the same size counted together.
  const orderable = useMemo(() => {
    const groups = new Map<string, NewCartLine>();
    for (const item of scene.items) {
      if (item.hidden) continue;
      const line = toCartLine(item, productIndex);
      if (!line) continue;
      const key = `${line.productId}:${line.variantId}`;
      const seen = groups.get(key);
      groups.set(key, seen ? { ...seen, quantity: (seen.quantity ?? 1) + 1 } : line);
    }
    return [...groups.values()];
  }, [scene.items, productIndex]);
  const orderTotal = orderable.reduce((sum, l) => sum + l.unitPriceCents * (l.quantity ?? 1), 0);
  const orderCount = orderable.reduce((sum, l) => sum + (l.quantity ?? 1), 0);

  const spots = useMemo(() => (detection ? suggestFreeSpots(detection, 3) : []), [detection]);
  const overlays = showSurfaces ? [...spots, ...(detection?.objects ?? [])] : [];

  const measureLength = measure ? dist(measure.a, measure.b) : 0;
  const pendingProduct = pending ? productIndex.get(pending.productId) : undefined;
  const loadFailures = scene.items.filter((i) => failed.has(i.artworkKey));

  // ---------------------------------------------------------------------------
  // Render
  // ---------------------------------------------------------------------------

  const tabs: { id: Tab; label: string; badge?: number }[] = [
    { id: "products", label: "Products" },
    { id: "item", label: "Selected", badge: scene.items.length || undefined },
    { id: "room", label: "Room" },
    { id: "places", label: "Places" },
  ];

  return (
    <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_25rem] lg:items-start">
      <div className="min-w-0">
        {/* toolbar */}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => dispatch({ type: "undo" })}
            disabled={!canUndo(state)}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-paper-line bg-paper-white px-4 text-sm font-semibold transition hover:border-ink disabled:pointer-events-none disabled:opacity-40"
            title="Undo (Ctrl+Z)"
          >
            <UndoIcon size={17} /> Undo
          </button>
          <button
            type="button"
            onClick={() => dispatch({ type: "redo" })}
            disabled={!canRedo(state)}
            className="inline-flex h-10 items-center gap-1.5 rounded-full border border-paper-line bg-paper-white px-4 text-sm font-semibold transition hover:border-ink disabled:pointer-events-none disabled:opacity-40"
            title="Redo (Ctrl+Shift+Z)"
          >
            <RedoIcon size={17} /> Redo
          </button>
          {photo && (
            <>
              <label
                htmlFor={photoInputId}
                className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-paper-line bg-paper-white px-4 text-sm font-semibold transition hover:border-ink"
              >
                <UploadIcon size={17} /> Change photo
              </label>
              <button
                type="button"
                onClick={savePicture}
                disabled={busy !== null || scene.items.length === 0}
                className="inline-flex h-10 items-center gap-1.5 rounded-full border border-paper-line bg-paper-white px-4 text-sm font-semibold transition hover:border-ink disabled:pointer-events-none disabled:opacity-40"
              >
                <DownloadIcon size={17} /> {busy === "saving" ? "Saving…" : "Save picture"}
              </button>
            </>
          )}
        </div>

        {/* stage */}
        {photo && renderInput ? (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files[0];
              if (f) void loadPhoto(f);
            }}
            className={dragOver ? "rounded-2xl ring-2 ring-gold" : ""}
          >
            <StageView
              photo={photo}
              render={renderInput}
              items={scene.items}
              selectedId={scene.selectedId}
              perspective={perspective}
              surfaces={overlays}
              measure={measure}
              describedBy={helpId}
              onSelect={(id) => dispatch({ type: "select", id })}
              onQuadChange={setQuad}
              onGesture={gesture}
              onSurface={placeOnSurface}
              onMeasureChange={setMeasure}
            />
            <p id={helpId} className="mt-3 text-center text-xs leading-relaxed text-ink-muted">
              Drag an item to move it · corner dots resize (or reshape in Perspective mode) · blue dot rotates · arrow keys nudge, + − resize, [ ] rotate, Delete removes
            </p>
          </div>
        ) : (
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOver(true);
            }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              const f = e.dataTransfer.files[0];
              if (f) void loadPhoto(f);
            }}
            className={`flex min-h-[26rem] flex-col items-center justify-center rounded-3xl border-2 border-dashed px-6 py-14 text-center transition ${dragOver ? "border-ink bg-gold/20" : "border-paper-line bg-paper-white"}`}
          >
            <span className="flex size-16 items-center justify-center rounded-full bg-ink text-gold">
              <UploadIcon size={28} />
            </span>
            <h2 className="mt-5 font-display text-2xl font-extrabold tracking-tight">Add a photo of your space</h2>
            <p className="mt-2 max-w-md text-[15px] leading-relaxed text-ink-muted text-pretty">
              A wall, a bedroom, a laptop, a phone or a desk. We&apos;ll find a good spot and show your pick there — with the room&apos;s light and shadows.
            </p>
            {pendingProduct && (
              <p className="mt-4 rounded-full bg-gold/30 px-4 py-2 text-sm font-semibold">Ready to place “{pendingProduct.name}” on your photo</p>
            )}
            <div className="mt-7 flex flex-wrap justify-center gap-3">
              <label htmlFor={photoInputId} className="inline-flex h-12 cursor-pointer items-center gap-2 rounded-full bg-ink px-7 text-[15px] font-semibold text-paper transition hover:bg-ink-soft">
                Choose a photo
              </label>
              <label htmlFor={cameraInputId} className="inline-flex h-12 cursor-pointer items-center gap-2 rounded-full border border-ink/30 px-7 text-[15px] font-semibold transition hover:border-ink">
                Take a photo
              </label>
            </div>
            <p className="mt-5 max-w-sm text-xs leading-relaxed text-ink-muted">
              Your photo stays on your device. Nothing is uploaded unless you choose to share a preview with your order.
            </p>
            {photoError && (
              <p role="alert" className="mt-4 max-w-md rounded-xl bg-blush/30 px-4 py-3 text-sm font-medium">
                {photoError}
              </p>
            )}
          </div>
        )}

        <input id={photoInputId} type="file" accept={PHOTO_ACCEPT} className="sr-only" onChange={onPhotoInput} />
        <input id={cameraInputId} type="file" accept="image/*" capture="environment" className="sr-only" onChange={onPhotoInput} />

        <div className="mt-4 min-h-12" role="status" aria-live="polite">
          {photo && photoError && <p className="rounded-xl bg-blush/30 px-4 py-3 text-sm font-medium">{photoError}</p>}
          {loadFailures.length > 0 && (
            <p className="rounded-xl bg-blush/30 px-4 py-3 text-sm font-medium">
              {loadFailures.map((i) => i.label).join(", ")}: the artwork image could not be loaded, so it isn&apos;t shown. Try again later.
            </p>
          )}
          {notice && (
            <p className={`rounded-xl px-4 py-3 text-sm font-medium ${notice.tone === "error" ? "bg-blush/30" : notice.tone === "ok" ? "bg-gold/30" : "bg-sky/20"}`}>{notice.text}</p>
          )}
        </div>

        {/* items in the photo */}
        {scene.items.length > 0 && (
          <div className="mt-2">
            <h2 className="text-xs font-bold uppercase tracking-[0.14em] text-ink-muted">In your photo</h2>
            <ul className="mt-2 flex flex-wrap gap-2">
              {scene.items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => {
                      dispatch({ type: "select", id: item.id });
                      setTab("item");
                    }}
                    aria-pressed={item.id === scene.selectedId}
                    className={`rounded-full border px-4 py-2 text-sm font-semibold transition ${item.id === scene.selectedId ? "border-ink bg-ink text-paper" : "border-paper-line bg-paper-white hover:border-ink"} ${item.hidden ? "opacity-60 line-through" : ""}`}
                  >
                    {item.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}

        {orderable.length > 0 && (
          <div className="mt-6 rounded-3xl bg-paper-white p-5 ring-1 ring-ink/5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="font-display text-lg font-bold">Love it? Order {orderCount === 1 ? "this" : `these ${orderCount}`}</p>
                <p className="text-sm text-ink-muted">
                  {orderable.map((l) => `${(l.quantity ?? 1) > 1 ? `${l.quantity} × ` : ""}${l.name} (${l.sizeLabel})`).join(" · ")} — {formatMAD(orderTotal)}
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void addLines(orderable)} disabled={busy !== null}>
                  {busy === "sharing" ? "Adding…" : `Add ${orderCount === 1 ? "to cart" : "all to cart"}`}
                </Button>
                <Link
                  href="/cart"
                  className="inline-flex h-11 items-center rounded-full border border-ink/30 px-6 text-sm font-semibold transition hover:border-ink hover:bg-ink hover:text-paper"
                >
                  View cart
                </Link>
              </div>
            </div>
            <label className="mt-4 flex cursor-pointer items-start gap-3 border-t border-paper-line pt-4 text-sm leading-relaxed">
              <input type="checkbox" checked={share} onChange={(e) => setShare(e.target.checked)} className="mt-1 size-4 shrink-0 accent-ink" />
              <span>
                <strong className="font-semibold">Send StreamSphere this picture with my order.</strong>{" "}
                <span className="text-ink-muted">
                  It uploads the picture above — your room photo with the items on it — and adds a link to your WhatsApp message so we can see what you have in mind. Anyone with the link can
                  open it. Leave this off and nothing leaves your device.
                </span>
              </span>
            </label>
          </div>
        )}
      </div>

      {/* side panel */}
      <aside className="rounded-3xl bg-paper-white p-5 ring-1 ring-ink/5 lg:sticky lg:top-24" aria-label="Studio controls">
        <div role="tablist" aria-label="Studio sections" className="mb-5 grid grid-cols-4 gap-1 rounded-full bg-paper p-1">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              type="button"
              id={`tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`panel-${t.id}`}
              onClick={() => setTab(t.id)}
              className={`relative h-10 rounded-full text-[13px] font-semibold transition ${tab === t.id ? "bg-ink text-paper" : "hover:bg-ink/6"}`}
            >
              {t.label}
              {t.badge ? <span className="ml-1 text-[11px] opacity-70">{t.badge}</span> : null}
            </button>
          ))}
        </div>

        <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
          {tab === "products" && (
            <ProductPicker
              products={products}
              pendingId={pending?.productId ?? null}
              photoReady={!!photo}
              disabledAdd={false}
              onAdd={(p) => void addProduct(p)}
              onAddFile={(f) => void addCustom(f)}
            />
          )}

          {tab === "item" &&
            (selected && photo ? (
              <ItemPanel
                item={selected}
                product={product}
                photoWidth={photo.width}
                pxPerMm={scene.settings.pxPerMm}
                perspective={perspective}
                canGoForward={itemIndex < scene.items.length - 1}
                canGoBack={itemIndex > 0}
                onPerspective={setPerspective}
                onVariant={changeVariant}
                onWidth={(pct) => applyToSelected((i) => setQuadWidth(i.quad, (pct / 100) * photo.width))}
                onRotation={(deg) => applyToSelected((i) => setQuadRotation(i.quad, degToRad(deg)))}
                onRectify={() => applyToSelected((i) => rectifyQuad(i.quad))}
                onRealSize={showRealSize}
                onType={(type) => dispatch({ type: "patchItem", id: selected.id, patch: { type } })}
                onDuplicate={duplicate}
                onDelete={remove}
                onReorder={(to) => dispatch({ type: "reorder", id: selected.id, to })}
                onHidden={() => dispatch({ type: "patchItem", id: selected.id, patch: { hidden: !selected.hidden } })}
                onAddToCart={() => addToCart(selected)}
                cartBusy={busy !== null}
                onGesture={gesture}
              />
            ) : (
              <p className="rounded-xl bg-paper px-4 py-6 text-center text-sm leading-relaxed text-ink-muted">
                {scene.items.length === 0
                  ? "Nothing placed yet. Choose a product from the Products tab."
                  : "Tap an item in your photo (or in the “In your photo” list) to adjust it."}
              </p>
            ))}

          {tab === "room" && (
            <ScenePanel
              settings={scene.settings}
              autoLightAngle={autoLight.angleDeg}
              measure={measure}
              measureLengthPx={measureLength}
              onSettings={updateSettings}
              onGesture={gesture}
              onStartMeasure={() => photo && setMeasure({ a: { x: photo.width * 0.3, y: photo.height * 0.62 }, b: { x: photo.width * 0.7, y: photo.height * 0.62 } })}
              onApplyMeasure={(cm) => {
                if (measureLength < 4) return;
                updateSettings({ pxPerMm: measureLength / (cm * 10) });
                setMeasure(null);
                say("Scale set. Choose a size on an item and press “Show at real size”.", "ok");
              }}
              onCancelMeasure={() => setMeasure(null)}
            />
          )}

          {tab === "places" && (
            <SurfacesPanel
              photoReady={!!photo}
              spots={spots}
              objects={detection?.objects ?? []}
              objectStatus={objectStatus}
              objectMessage={objectMessage}
              show={showSurfaces}
              hasSelection={!!selected}
              onShow={setShowSurfaces}
              onFindObjects={() => void findObjects()}
              onPlace={placeOnSurface}
            />
          )}
        </div>
      </aside>
    </div>
  );
}
