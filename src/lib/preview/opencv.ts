/**
 * OpenCV.js, loaded on demand, for finding rectangle-like things in a photo
 * (screens, laptop lids, phones, picture frames, notebooks).
 *
 * The 13 MB library is NOT part of the page bundle: `scripts/copy-vendor.mjs` copies it
 * to /vendor/opencv.js (git-ignored) and it is fetched from our own origin the first
 * time a customer asks the studio to look for surfaces. Nothing is uploaded: it runs
 * in the browser, on the photo that never leaves the device.
 */

import type * as CvModule from "@techstark/opencv-js";
import { polygonArea, type Point, type Quad } from "./geometry";
import { isPlausibleSurface, orderQuadPoints, type Surface } from "./surfaces";

export type Cv = typeof CvModule;

export const OPENCV_URL = "/vendor/opencv.js";

let loading: Promise<Cv> | null = null;

async function whenReady(): Promise<Cv> {
  // Depending on the build, `cv` is a Promise of the module, or the module with a late runtime.
  let cv = (globalThis as unknown as { cv: unknown }).cv as Cv & { then?: unknown; onRuntimeInitialized?: () => void };
  if (cv && typeof cv.then === "function") {
    cv = (await (cv as unknown as Promise<Cv>)) as Cv & { then?: unknown };
  } else if (cv && !("Mat" in cv)) {
    await new Promise<void>((resolve) => {
      (cv as { onRuntimeInitialized?: () => void }).onRuntimeInitialized = () => resolve();
    });
  }
  return cv;
}

/** Loads (once) and returns the OpenCV module. Rejects with a readable error if it can't be loaded. */
export function loadOpenCv(): Promise<Cv> {
  if (loading) return loading;
  loading = new Promise<Cv>((resolve, reject) => {
    const fail = () => reject(new Error("The surface finder could not be loaded. You can still place items by hand."));
    if ((globalThis as unknown as { cv?: unknown }).cv) {
      whenReady().then(resolve, fail);
      return;
    }
    const script = document.createElement("script");
    script.src = OPENCV_URL;
    script.async = true;
    script.onload = () => whenReady().then(resolve, fail);
    script.onerror = () => {
      script.remove();
      fail();
    };
    document.head.appendChild(script);
  }).catch((error: unknown) => {
    loading = null; // allow a retry
    throw error;
  });
  return loading;
}

function median(data: Uint8Array | Uint8ClampedArray): number {
  const histogram = new Uint32Array(256);
  for (let i = 0; i < data.length; i++) histogram[data[i]]++;
  let sum = 0;
  for (let v = 0; v < 256; v++) {
    sum += histogram[v];
    if (sum >= data.length / 2) return v;
  }
  return 128;
}

/**
 * Finds convex four-cornered shapes (frames, screens, lids, phones) in the image.
 * Corners are returned in the image's own pixel coordinates.
 */
export function findQuads(cv: Cv, image: ImageData): { quad: Quad; rectangularity: number }[] {
  const src = cv.matFromImageData(image);
  const gray = new cv.Mat();
  const soft = new cv.Mat();
  const edges = new cv.Mat();
  const kernel = cv.Mat.ones(3, 3, cv.CV_8U);
  const contours = new cv.MatVector();
  const hierarchy = new cv.Mat();
  const found: { quad: Quad; rectangularity: number }[] = [];

  try {
    cv.cvtColor(src, gray, cv.COLOR_RGBA2GRAY);
    cv.GaussianBlur(gray, soft, new cv.Size(5, 5), 0);
    const m = median(soft.data);
    cv.Canny(soft, edges, Math.max(12, 0.66 * m), Math.min(250, Math.max(60, 1.33 * m)));
    cv.dilate(edges, edges, kernel);
    cv.findContours(edges, contours, hierarchy, cv.RETR_LIST, cv.CHAIN_APPROX_SIMPLE);

    const minArea = image.width * image.height * 0.012;
    for (let i = 0; i < contours.size(); i++) {
      const contour = contours.get(i);
      try {
        const area = cv.contourArea(contour);
        if (area < minArea) continue;
        const approx = new cv.Mat();
        try {
          cv.approxPolyDP(contour, approx, 0.02 * cv.arcLength(contour, true), true);
          if (approx.rows !== 4 || !cv.isContourConvex(approx)) continue;
          const points: Point[] = [];
          for (let k = 0; k < 4; k++) points.push({ x: approx.data32S[k * 2], y: approx.data32S[k * 2 + 1] });
          const quadArea = polygonArea(points);
          if (quadArea <= 0) continue;
          found.push({ quad: orderQuadPoints(points), rectangularity: Math.min(1, area / quadArea) });
        } finally {
          approx.delete();
        }
      } finally {
        contour.delete();
      }
    }
  } finally {
    for (const m of [src, gray, soft, edges, kernel, hierarchy]) m.delete();
    contours.delete();
  }
  return found;
}

/** Quads → surfaces in photo coordinates, filtered and ranked. */
export function quadsToSurfaces(found: { quad: Quad; rectangularity: number }[], analysis: { width: number; height: number }, scale: number): Surface[] {
  return found
    .filter(({ quad }) => isPlausibleSurface(quad, analysis))
    .map(({ quad, rectangularity }, i) => {
      const q = quad.map((p) => ({ x: p.x * scale, y: p.y * scale })) as Quad;
      return {
        id: `object-${i}`,
        kind: "object" as const,
        label: "Flat surface",
        quad: q,
        score: (polygonArea(quad) / (analysis.width * analysis.height)) * (0.4 + 0.6 * rectangularity),
      };
    });
}
