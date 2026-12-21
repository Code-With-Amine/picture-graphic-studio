/**
 * Renders one mockup: paints the scene, then hands it to the existing preview compositor, which warps the
 * printed product onto it with true perspective, matches the scene's light, and casts a shadow that follows
 * the sticker's own outline. Browser only. The output is a presentation picture, never production artwork.
 */
import { sha256Hex } from "../deflate";
import { renderScene } from "@/lib/preview/render";
import { blurGrid, gridFromRGBA } from "@/lib/preview/lighting";
import type { Quad } from "@/lib/preview/geometry";
import type { Decal } from "./decal";
import { paintScene } from "./paint";
import { buildMockupScene, DEFAULT_MOCKUP_SIZE, type MockupKind, type SceneInput } from "./scenes";
import { makeProjector } from "./vec";

export interface MockupResult {
  kind: MockupKind;
  blob: Blob;
  width: number;
  height: number;
  sha256: string;
  /** 1 = the product is shown at its real size relative to the object. */
  scale: number;
  note?: string;
}

export interface RenderMockupOptions {
  width?: number;
  height?: number;
  hang?: SceneInput["hang"];
  framing?: SceneInput["framing"];
  type?: "image/jpeg" | "image/png";
  quality?: number;
}

export async function renderMockup(kind: MockupKind, decal: Decal, options: RenderMockupOptions = {}): Promise<MockupResult> {
  const width = options.width ?? DEFAULT_MOCKUP_SIZE.width;
  const height = options.height ?? DEFAULT_MOCKUP_SIZE.height;
  const scene = buildMockupScene(kind, { widthMm: decal.widthMm, heightMm: decal.heightMm, width, height, hang: options.hang, framing: options.framing });

  const room = document.createElement("canvas");
  room.width = width;
  room.height = height;
  const rctx = room.getContext("2d")!;
  paintScene(rctx, scene);

  // the scene's own light, read at low resolution
  const small = document.createElement("canvas");
  small.width = 96;
  small.height = Math.max(8, Math.round((96 * height) / width));
  const sctx = small.getContext("2d")!;
  sctx.drawImage(room, 0, 0, small.width, small.height);
  const sample = sctx.getImageData(0, 0, small.width, small.height);
  const lightGrid = blurGrid(gridFromRGBA(sample.data, sample.width, sample.height), 3);

  const proj = makeProjector(scene.camera);
  const quad = scene.decal.corners.map((c) => {
    const p = proj.project(c);
    return { x: p.x, y: p.y };
  }) as Quad;

  const out = document.createElement("canvas");
  out.width = width;
  out.height = height;
  renderScene(
    out.getContext("2d")!,
    {
      photo: room,
      photoWidth: width,
      photoHeight: height,
      items: [{ quad, image: decal.canvas, type: kind === "wall" ? "poster" : "sticker" }],
      // Presentation pictures should look clean: only a trace of film grain and softness.
      settings: { lighting: kind === "wall" ? 0.55 : 0.7, shadow: kind === "wall" ? 0.8 : 0.9, realism: kind === "wall" ? 0.18 : 0.25, lightAngleDeg: scene.lightAngleDeg },
      lightGrid,
    },
    { scale: 1, quality: "final" },
  );

  const type = options.type ?? "image/jpeg";
  const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, type, options.quality ?? 0.92));
  if (!blob) throw new Error("Your browser could not save the mockup picture.");
  const sha256 = await sha256Hex(new Uint8Array(await blob.arrayBuffer()));
  return { kind, blob, width, height, sha256, scale: scene.decal.scale, note: scene.decal.note };
}
