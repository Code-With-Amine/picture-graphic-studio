/**
 * Makes the gallery pictures of one product. Browser only (canvas). Deterministic: the same artwork and settings
 * give the same pictures, because every choice (palette, close-up corner) comes from a hash of the artwork, never
 * from chance. The artwork itself is only ever drawn whole and unaltered into the scene.
 */
import { sha256Hex } from "@/lib/print/deflate";
import { renderMockup } from "@/lib/print/mockup/render";
import type { Decal } from "@/lib/print/mockup/decal";
import type { FrameColor } from "./frame";
import { GALLERY_SIZE, type GalleryKind } from "./kinds";
import { canvasToJpeg } from "./kit";
import { renderPhotoScene } from "./photo-scene";
import { renderPosterDetail, renderPosterFrame } from "./poster-scenes";
import type { SceneSpec } from "./scenes";
import { renderStickerHero } from "./sticker-scenes";

export interface GalleryPicture {
  kind: GalleryKind;
  blob: Blob;
  width: number;
  height: number;
  sha256: string;
  /** Something the administrator should know about this picture (for example, a sticker shown smaller than life). */
  note?: string;
}

/** A scene photograph with its marked poster spot, already loaded. */
export interface LoadedScene {
  spec: SceneSpec;
  photo: HTMLCanvasElement;
}
/** The two rooms (real photographs) a poster is shown in. */
export interface PosterScenes {
  wall: LoadedScene;
  lifestyle: LoadedScene;
}

export interface PosterSource {
  product: "poster";
  /** The room photographs for the wall and lifestyle pictures. */
  scenes: PosterScenes;
  /** The artwork, whole. */
  art: HTMLCanvasElement;
  seed: number;
  frameColor?: FrameColor;
}

export interface StickerSource {
  product: "sticker";
  /** The finished die-cut sticker (artwork + border). */
  decal: Decal;
  seed: number;
}

export type GallerySource = PosterSource | StickerSource;

const DEVICE_FRAMING = {
  "sticker-laptop": { kind: "laptop", zoom: 0.8 },
  "sticker-phone": { kind: "phone", zoom: 0.85 },
  "sticker-notebook": { kind: "notebook", zoom: 0.95 },
} as const;

export async function renderGalleryPicture(kind: GalleryKind, source: GallerySource): Promise<GalleryPicture> {
  const { width, height } = GALLERY_SIZE;
  if (source.product === "poster") {
    const input = { art: source.art, seed: source.seed, frameColor: source.frameColor };
    const room = (place: "wall" | "lifestyle") => {
      const s = source.scenes[place];
      return renderPhotoScene({ photo: s.photo, spec: s.spec, art: source.art, frameColor: source.frameColor, seed: source.seed });
    };
    const canvas = kind === "poster-frame" ? renderPosterFrame(input) : kind === "poster-wall" ? room("wall") : kind === "poster-detail" ? renderPosterDetail(input) : kind === "poster-lifestyle" ? room("lifestyle") : null;
    if (!canvas) throw new Error(`${kind} is not a poster picture.`);
    const blob = await canvasToJpeg(canvas, 0.9);
    return { kind, blob, width, height, sha256: await sha256Hex(new Uint8Array(await blob.arrayBuffer())) };
  }
  if (kind === "sticker-hero") {
    const blob = await canvasToJpeg(renderStickerHero({ sticker: source.decal.canvas, seed: source.seed }), 0.9);
    return { kind, blob, width, height, sha256: await sha256Hex(new Uint8Array(await blob.arrayBuffer())) };
  }
  const device = DEVICE_FRAMING[kind as keyof typeof DEVICE_FRAMING];
  if (!device) throw new Error(`${kind} is not a sticker picture.`);
  const r = await renderMockup(device.kind, source.decal, { width, height, framing: { zoom: device.zoom, onDecal: true }, quality: 0.9 });
  return { kind, blob: r.blob, width: r.width, height: r.height, sha256: r.sha256, note: r.note };
}
