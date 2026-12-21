"use client";
/** Loads the built-in scene photographs (browser only). Each is fetched once and reused. */
import { makeCanvas, context } from "./kit";
import type { LoadedScene, PosterScenes } from "./generate";
import { cropCorners, pickScenes, SCENE_SIZE, type SceneSpec } from "./scenes";

const photos = new Map<string, Promise<HTMLCanvasElement>>();

export function loadScenePhoto(spec: SceneSpec): Promise<HTMLCanvasElement> {
  let p = photos.get(spec.id);
  if (!p) {
    p = (async () => {
      const r = await fetch(spec.src);
      if (!r.ok) throw new Error(`The room photo “${spec.id}” could not be loaded (${r.status}).`);
      const bmp = await createImageBitmap(await r.blob());
      const c = makeCanvas(SCENE_SIZE.width, SCENE_SIZE.height);
      const ctx = context(c);
      ctx.imageSmoothingQuality = "high";
      // only the shown part of the photo, zoomed to the picture size
      const { x, y, s } = spec.crop;
      ctx.drawImage(bmp, x * bmp.width, y * bmp.height, s * bmp.width, s * bmp.height, 0, 0, SCENE_SIZE.width, SCENE_SIZE.height);
      bmp.close();
      return c;
    })();
    photos.set(spec.id, p);
    p.catch(() => photos.delete(spec.id));
  }
  return p;
}

/** The wall picture's room and the lifestyle picture's room for this artwork. */
export async function loadPosterScenes(seed: number): Promise<PosterScenes> {
  const { wall, lifestyle } = pickScenes(seed);
  // the spot is handed on in the coordinates of the shown part, which is what the compositor works in
  const load = async (spec: SceneSpec): Promise<LoadedScene> => ({ spec: { ...spec, crop: { x: 0, y: 0, s: 1 }, corners: cropCorners(spec) }, photo: await loadScenePhoto(spec) });
  return { wall: await load(wall), lifestyle: await load(lifestyle) };
}
