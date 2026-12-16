"use client";

import Image from "next/image";
import { useId, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { CopyIcon, EyeIcon, ImageIcon, LayersIcon, RotateIcon, SearchIcon, SparkleIcon, TrashIcon, UploadIcon } from "@/components/ui/icons";
import type { PreviewProduct, PreviewVariant } from "@/lib/data/types";
import { formatMAD } from "@/lib/money";
import { PHOTO_ACCEPT } from "@/lib/preview/images";
import { quadHeight, quadRotation, quadWidth, radToDeg, type Quad } from "@/lib/preview/geometry";
import type { SceneItem, SceneSettings } from "@/lib/preview/scene";
import type { Surface } from "@/lib/preview/surfaces";
import type { Measure } from "./StageView";

const mmToCm = (mm: number) => `${Number((mm / 10).toFixed(1))}`;

export const variantLabel = (v: PreviewVariant) =>
  `${v.sizeLabel}${v.material ? ` · ${v.material}` : ""}${v.widthMm && v.heightMm ? ` · ${mmToCm(v.widthMm)}×${mmToCm(v.heightMm)} cm` : ""}`;

const fieldInput =
  "h-11 w-full rounded-xl border border-paper-line bg-paper-white px-3.5 text-[15px] outline-none transition placeholder:text-ink-muted/60 focus:border-ink";
const smallButton =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-full border border-paper-line bg-paper-white px-4 text-sm font-semibold transition " +
  "hover:border-ink disabled:pointer-events-none disabled:opacity-40";

function Range({
  label,
  value,
  min,
  max,
  step = 1,
  display,
  onChange,
  onStart,
  onEnd,
  disabled,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  display: string;
  onChange: (v: number) => void;
  onStart: () => void;
  onEnd: () => void;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="py-1.5">
      <div className="flex items-baseline justify-between">
        <label htmlFor={id} className="text-sm font-semibold">
          {label}
        </label>
        <output htmlFor={id} className="text-sm tabular-nums text-ink-muted">
          {display}
        </output>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        onPointerDown={onStart}
        onPointerUp={onEnd}
        onPointerCancel={onEnd}
        onBlur={onEnd}
        className="mt-1 h-9 w-full cursor-pointer accent-ink disabled:opacity-40"
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Products
// ---------------------------------------------------------------------------

export function ProductPicker({
  products,
  pendingId,
  photoReady,
  disabledAdd,
  onAdd,
  onAddFile,
}: {
  products: readonly PreviewProduct[];
  pendingId: string | null;
  photoReady: boolean;
  disabledAdd: boolean;
  onAdd: (product: PreviewProduct) => void;
  onAddFile: (file: File) => void;
}) {
  const [query, setQuery] = useState("");
  const [type, setType] = useState<"all" | "poster" | "sticker">("all");
  const searchId = useId();
  const fileId = useId();

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return products.filter((p) => (type === "all" || p.productType === type) && (!q || p.name.toLowerCase().includes(q)));
  }, [products, query, type]);

  const tab = (value: typeof type, label: string) => (
    <button
      type="button"
      onClick={() => setType(value)}
      aria-pressed={type === value}
      className={`rounded-full px-3.5 py-1.5 text-sm font-semibold transition ${type === value ? "bg-ink text-paper" : "hover:bg-ink/6"}`}
    >
      {label}
    </button>
  );

  return (
    <div>
      {!photoReady && (
        <p className="mb-4 rounded-xl bg-gold/25 px-4 py-3 text-sm leading-relaxed">
          Choose a product, then add a photo of your space — it will be placed for you as soon as the photo is ready.
        </p>
      )}

      {products.length > 0 ? (
        <>
          <div className="relative">
            <label htmlFor={searchId} className="sr-only">
              Search products
            </label>
            <SearchIcon size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink-muted" />
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search products"
              className={`${fieldInput} pl-10`}
            />
          </div>
          <div className="mt-3 flex gap-1" role="group" aria-label="Filter by type">
            {tab("all", "All")}
            {tab("poster", "Posters")}
            {tab("sticker", "Stickers")}
          </div>

          {shown.length === 0 ? (
            <p className="mt-6 text-center text-sm text-ink-muted">Nothing matches “{query}”.</p>
          ) : (
            <ul className="mt-4 grid max-h-[26rem] grid-cols-2 gap-3 overflow-y-auto pr-1">
              {shown.map((p) => {
                const from = Math.min(...p.variants.map((v) => v.priceCents));
                const pending = pendingId === p.id;
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => onAdd(p)}
                      disabled={disabledAdd}
                      aria-label={`Place ${p.name} in your photo`}
                      className={`group block w-full overflow-hidden rounded-2xl border bg-paper-white text-left transition hover:border-ink disabled:opacity-50 ${pending ? "border-ink ring-2 ring-gold" : "border-paper-line"}`}
                    >
                      <span className="relative block aspect-[4/5] bg-paper-deep">
                        <Image src={p.imageUrl} alt="" fill sizes="160px" quality={60} className="object-cover transition duration-300 group-hover:scale-[1.03]" />
                        {pending && <span className="absolute left-2 top-2 rounded-full bg-gold px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide">Waiting for photo</span>}
                      </span>
                      <span className="block px-3 py-2.5">
                        <span className="block truncate text-sm font-semibold">{p.name}</span>
                        <span className="block text-xs capitalize text-ink-muted">
                          {p.productType} · from {formatMAD(from)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      ) : (
        <p className="rounded-xl bg-paper px-4 py-5 text-center text-sm leading-relaxed text-ink-muted">
          The shop has no products to preview yet. You can still try your own image below.
        </p>
      )}

      <div className="mt-5 border-t border-paper-line pt-5">
        <p className="text-sm font-semibold">Have your own design?</p>
        <p className="mt-1 text-xs leading-relaxed text-ink-muted">Add any image from your device to see how it would look. It stays in your browser.</p>
        <label htmlFor={fileId} className={`${smallButton} mt-3 cursor-pointer`}>
          <UploadIcon size={16} /> Add my own image
        </label>
        <input
          id={fileId}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) onAddFile(f);
          }}
        />
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// The selected item
// ---------------------------------------------------------------------------

export function ItemPanel({
  item,
  product,
  photoWidth,
  pxPerMm,
  perspective,
  canGoForward,
  canGoBack,
  onPerspective,
  onVariant,
  onWidth,
  onRotation,
  onRectify,
  onRealSize,
  onType,
  onDuplicate,
  onDelete,
  onReorder,
  onHidden,
  onAddToCart,
  cartBusy = false,
  onGesture,
}: {
  item: SceneItem;
  product: PreviewProduct | undefined;
  photoWidth: number;
  pxPerMm: number | null;
  perspective: boolean;
  canGoForward: boolean;
  canGoBack: boolean;
  onPerspective: (on: boolean) => void;
  onVariant: (variantId: string) => void;
  onWidth: (percentOfPhoto: number) => void;
  onRotation: (degrees: number) => void;
  onRectify: () => void;
  onRealSize: () => void;
  onType: (type: "poster" | "sticker") => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onReorder: (to: "forward" | "back") => void;
  onHidden: () => void;
  onAddToCart: () => void;
  cartBusy?: boolean;
  onGesture: (phase: "start" | "end") => void;
}) {
  const variantId = useId();
  const quad: Quad = item.quad;
  const widthPct = Math.round((quadWidth(quad) / photoWidth) * 1000) / 10;
  const rotation = Math.round(radToDeg(quadRotation(quad)) * 2) / 2;
  const variant = product?.variants.find((v) => v.id === item.variantId) ?? product?.variants[0];
  const heightPct = Math.round((quadHeight(quad) / photoWidth) * 1000) / 10;
  const canReal = !!(pxPerMm && variant?.widthMm && variant.heightMm);

  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-display text-lg font-bold">{item.label}</p>
          <p className="text-xs text-ink-muted">{item.productId ? (item.type === "poster" ? "Poster" : "Sticker") : `Your own ${item.type}`}</p>
        </div>
        <div className="flex shrink-0 gap-1">
          <button type="button" onClick={onDuplicate} className="inline-flex size-10 items-center justify-center rounded-full border border-paper-line transition hover:border-ink" aria-label="Duplicate this item" title="Duplicate (Ctrl+D)">
            <CopyIcon size={17} />
          </button>
          <button type="button" onClick={onDelete} className="inline-flex size-10 items-center justify-center rounded-full border border-paper-line text-blush-deep transition hover:border-blush-deep" aria-label="Remove this item" title="Remove (Delete)">
            <TrashIcon size={17} />
          </button>
        </div>
      </div>

      {product && product.variants.length > 0 && (
        <div className="mt-4">
          <label htmlFor={variantId} className="text-sm font-semibold">
            Size &amp; material
          </label>
          <select id={variantId} value={variant?.id ?? ""} onChange={(e) => onVariant(e.target.value)} className={`${fieldInput} mt-1.5`}>
            {product.variants.map((v) => (
              <option key={v.id} value={v.id}>
                {variantLabel(v)} — {formatMAD(v.priceCents)}
              </option>
            ))}
          </select>
          {canReal ? (
            <button type="button" onClick={onRealSize} className={`${smallButton} mt-2 w-full`}>
              <EyeIcon size={16} /> Show at real size ({mmToCm(variant!.widthMm!)}×{mmToCm(variant!.heightMm!)} cm)
            </button>
          ) : (
            variant?.widthMm &&
            variant.heightMm && (
              <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                Tip: under <strong>Room</strong>, tell us the length of something in your photo and we&apos;ll show this at its real size.
              </p>
            )
          )}
        </div>
      )}

      <div className="mt-4">
        <Range
          label="Size"
          value={Math.min(100, Math.max(2, widthPct))}
          min={2}
          max={100}
          step={0.5}
          display={`${widthPct}% of photo width`}
          onChange={onWidth}
          onStart={() => onGesture("start")}
          onEnd={() => onGesture("end")}
        />
        <Range
          label="Rotation"
          value={Math.max(-180, Math.min(180, rotation))}
          min={-180}
          max={180}
          step={0.5}
          display={`${rotation}°`}
          onChange={onRotation}
          onStart={() => onGesture("start")}
          onEnd={() => onGesture("end")}
        />
        <p className="sr-only">Height is {heightPct}% of the photo width.</p>
      </div>

      <fieldset className="mt-3">
        <legend className="text-sm font-semibold">Corner handles</legend>
        <div className="mt-1.5 grid grid-cols-2 gap-2">
          {([false, true] as const).map((on) => (
            <label key={String(on)} className="relative">
              <input type="radio" name="handle-mode" checked={perspective === on} onChange={() => onPerspective(on)} className="peer sr-only" />
              <span className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-paper-line bg-paper-white px-2 text-center text-sm font-semibold transition peer-checked:border-ink peer-checked:bg-ink peer-checked:text-paper peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sky-deep">
                {on ? "Perspective" : "Resize"}
              </span>
            </label>
          ))}
        </div>
        <p className="mt-2 text-xs leading-relaxed text-ink-muted">
          {perspective
            ? "Drag each corner on its own to match the angle of the wall, screen or lid."
            : "Drag a corner to resize evenly. Switch to Perspective to follow an angled surface."}
        </p>
      </fieldset>

      <div className="mt-4 flex flex-wrap gap-2">
        <button type="button" onClick={onRectify} className={smallButton}>
          Straighten perspective
        </button>
        <button type="button" onClick={() => onReorder("forward")} disabled={!canGoForward} className={smallButton}>
          <LayersIcon size={16} /> Bring forward
        </button>
        <button type="button" onClick={() => onReorder("back")} disabled={!canGoBack} className={smallButton}>
          Send back
        </button>
        <button type="button" onClick={onHidden} className={smallButton} aria-pressed={item.hidden}>
          {item.hidden ? "Show" : "Hide"}
        </button>
      </div>

      <fieldset className="mt-4">
        <legend className="text-sm font-semibold">How it sits on the surface</legend>
        <div className="mt-1.5 grid grid-cols-2 gap-2">
          {(["poster", "sticker"] as const).map((t) => (
            <label key={t} className="relative">
              <input type="radio" name="item-type" checked={item.type === t} onChange={() => onType(t)} className="peer sr-only" />
              <span className="flex min-h-11 cursor-pointer items-center justify-center rounded-xl border border-paper-line bg-paper-white px-2 text-sm font-semibold transition peer-checked:border-ink peer-checked:bg-ink peer-checked:text-paper peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-sky-deep">
                {t === "poster" ? "Hangs off the wall" : "Stuck flat"}
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {product && variant && (
        <Button className="mt-6 w-full" size="md" onClick={onAddToCart} disabled={cartBusy}>
          {cartBusy ? "Adding…" : `Add to cart — ${formatMAD(variant.priceCents)}`}
        </Button>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// The room: light, shadows, scale
// ---------------------------------------------------------------------------

export function ScenePanel({
  settings,
  autoLightAngle,
  measure,
  onSettings,
  onGesture,
  onStartMeasure,
  onApplyMeasure,
  onCancelMeasure,
  measureLengthPx,
}: {
  settings: SceneSettings;
  autoLightAngle: number;
  measure: Measure | null;
  measureLengthPx: number;
  onSettings: (patch: Partial<SceneSettings>) => void;
  onGesture: (phase: "start" | "end") => void;
  onStartMeasure: () => void;
  onApplyMeasure: (cm: number) => void;
  onCancelMeasure: () => void;
}) {
  const [cm, setCm] = useState("");
  const cmId = useId();
  const autoId = useId();
  const pct = (v: number) => `${Math.round(v * 100)}%`;
  const start = () => onGesture("start");
  const end = () => onGesture("end");
  const valid = Number(cm.replace(",", ".")) > 0;

  return (
    <div>
      <p className="mb-2 text-sm leading-relaxed text-ink-muted">
        The studio reads the light in your photo so the artwork looks like it really hangs there. Fine-tune it here.
      </p>
      <Range label="Match the room's light" value={settings.lighting} min={0} max={1} step={0.01} display={pct(settings.lighting)} onChange={(v) => onSettings({ lighting: v })} onStart={start} onEnd={end} />
      <Range label="Shadows" value={settings.shadow} min={0} max={1} step={0.01} display={pct(settings.shadow)} onChange={(v) => onSettings({ shadow: v })} onStart={start} onEnd={end} />
      <Range label="Camera realism (grain & softness)" value={settings.realism} min={0} max={1} step={0.01} display={pct(settings.realism)} onChange={(v) => onSettings({ realism: v })} onStart={start} onEnd={end} />

      <div className="mt-3 rounded-2xl bg-paper p-4">
        <label htmlFor={autoId} className="flex cursor-pointer items-center gap-3 text-sm font-semibold">
          <input
            id={autoId}
            type="checkbox"
            checked={settings.lightAngleDeg === null}
            onChange={(e) => onSettings({ lightAngleDeg: e.target.checked ? null : Math.round(autoLightAngle) })}
            className="size-4 accent-ink"
          />
          Work out the light direction from my photo
        </label>
        <Range
          label="Where the light comes from"
          value={settings.lightAngleDeg ?? Math.round(autoLightAngle)}
          min={-180}
          max={180}
          step={1}
          display={`${settings.lightAngleDeg ?? Math.round(autoLightAngle)}°`}
          disabled={settings.lightAngleDeg === null}
          onChange={(v) => onSettings({ lightAngleDeg: v })}
          onStart={start}
          onEnd={end}
        />
        <p className="text-xs leading-relaxed text-ink-muted">Shadows fall away from the light. 0° is the right of the photo, 90° is below, −90° is above.</p>
      </div>

      <div className="mt-5 border-t border-paper-line pt-5">
        <p className="text-sm font-semibold">Real size</p>
        {settings.pxPerMm ? (
          <div className="mt-2">
            <p className="text-sm leading-relaxed text-ink-muted">
              Scale is set: 10 cm on your wall is about {Math.round(settings.pxPerMm * 100)} px in this photo. Pick a size on an item and press <em>Show at real size</em>.
            </p>
            <button type="button" onClick={() => onSettings({ pxPerMm: null })} className="mt-2 text-sm font-semibold underline underline-offset-4">
              Clear the scale
            </button>
          </div>
        ) : measure ? (
          <div className="mt-2">
            <p className="text-sm leading-relaxed text-ink-muted">
              Drag the two red dots onto the ends of something whose length you know — a door, a sheet of A4, a bed — then enter its length.
            </p>
            <div className="mt-3 flex items-end gap-2">
              <div className="flex-1">
                <label htmlFor={cmId} className="text-xs font-semibold text-ink-muted">
                  Length between the dots (cm)
                </label>
                <input id={cmId} inputMode="decimal" value={cm} onChange={(e) => setCm(e.target.value)} placeholder="e.g. 200" className={`${fieldInput} mt-1`} />
              </div>
              <Button size="md" disabled={!valid || measureLengthPx < 4} onClick={() => onApplyMeasure(Number(cm.replace(",", ".")))}>
                Set
              </Button>
              <Button size="md" variant="ghost" onClick={onCancelMeasure}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-2">
            <p className="text-sm leading-relaxed text-ink-muted">Measure one thing in your photo and every size you pick is shown at its true scale. Most accurate on the same wall as the item.</p>
            <button type="button" onClick={onStartMeasure} className={`${smallButton} mt-3`}>
              Measure something in my photo
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Surfaces
// ---------------------------------------------------------------------------

export function SurfacesPanel({
  photoReady,
  spots,
  objects,
  objectStatus,
  objectMessage,
  show,
  hasSelection,
  onShow,
  onFindObjects,
  onPlace,
}: {
  photoReady: boolean;
  spots: readonly Surface[];
  objects: readonly Surface[];
  objectStatus: "idle" | "working" | "done" | "error";
  objectMessage: string | null;
  show: boolean;
  hasSelection: boolean;
  onShow: (show: boolean) => void;
  onFindObjects: () => void;
  onPlace: (surface: Surface) => void;
}) {
  const showId = useId();
  if (!photoReady) {
    return <p className="rounded-xl bg-paper px-4 py-5 text-sm leading-relaxed text-ink-muted">Add a photo and we&apos;ll look for wall space, screens, laptops and frames to put things on.</p>;
  }
  return (
    <div>
      <p className="text-sm leading-relaxed text-ink-muted">
        We found these places by looking at your photo — it never leaves your device.{" "}
        {hasSelection ? "Pick one to move the selected item onto it." : "Select an item, then pick a place to move it there."}
      </p>

      <label htmlFor={showId} className="mt-3 flex cursor-pointer items-center gap-3 text-sm font-semibold">
        <input id={showId} type="checkbox" checked={show} onChange={(e) => onShow(e.target.checked)} className="size-4 accent-ink" />
        Outline them on my photo
      </label>

      <h3 className="mt-5 text-xs font-bold uppercase tracking-[0.14em] text-ink-muted">Wall space</h3>
      {spots.length === 0 ? (
        <p className="mt-2 text-sm text-ink-muted">No clear wall space found — place items by hand, or try a photo with more empty wall.</p>
      ) : (
        <ul className="mt-2 space-y-2">
          {spots.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => onPlace(s)} className={`${smallButton} w-full justify-start`}>
                <SparkleIcon size={16} /> {s.label}
              </button>
            </li>
          ))}
        </ul>
      )}

      <h3 className="mt-5 text-xs font-bold uppercase tracking-[0.14em] text-ink-muted">Screens, frames &amp; laptops</h3>
      {objectStatus === "idle" && (
        <div className="mt-2">
          <p className="text-sm leading-relaxed text-ink-muted">
            Looking for rectangular things — like a laptop lid or phone — uses a vision tool (OpenCV) that downloads once, about 13 MB, from this website.
          </p>
          <button type="button" onClick={onFindObjects} className={`${smallButton} mt-3`}>
            <ImageIcon size={16} /> Find screens &amp; frames
          </button>
        </div>
      )}
      {objectStatus === "working" && (
        <p role="status" className="mt-2 text-sm text-ink-muted">
          Looking… the first time can take a few seconds.
        </p>
      )}
      {objectStatus === "error" && (
        <div className="mt-2">
          <p role="alert" className="text-sm text-blush-deep">
            {objectMessage ?? "The surface finder isn't available right now."}
          </p>
          <button type="button" onClick={onFindObjects} className={`${smallButton} mt-2`}>
            Try again
          </button>
        </div>
      )}
      {objectStatus === "done" &&
        (objects.length === 0 ? (
          <p className="mt-2 text-sm text-ink-muted">No clear rectangles found. You can still drag corners to fit any surface.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {objects.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => onPlace(s)} className={`${smallButton} w-full justify-start`}>
                  <RotateIcon size={16} /> {s.label}
                </button>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}

export { PHOTO_ACCEPT };
