/**
 * Surface detection for a customer's photo, entirely in the browser.
 *
 *   1. Wall space  — smooth, edge-free areas found with plain image maths (instant).
 *   2. Objects     — screens, frames, lids and phones found with OpenCV.js
 *                    (downloads the vision library the first time; optional).
 *
 * A failure in step 2 never blocks step 1: the studio still offers wall space and
 * manual placement.
 */

import { detectFlatMask } from "./freespace";
import { loadOpenCv, findQuads, quadsToSurfaces } from "./opencv";
import { sampleImage } from "./images";
import { suppressOverlaps, type Detection } from "./surfaces";

const ANALYSIS_EDGE = 420;

export interface PhotoSource {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
}

/** Fast part: wall space only. */
export function detectWallSpace(photo: PhotoSource): { detection: Detection; analysis: ImageData } {
  const analysis = sampleImage(photo.canvas, ANALYSIS_EDGE);
  const mask = detectFlatMask(analysis.data, analysis.width, analysis.height);
  return { detection: { mask, scale: photo.width / analysis.width, objects: [] }, analysis };
}

/** Slower part: rectangle-like objects. Returns `detection` with `objects` filled in. */
export async function detectObjects(detection: Detection, analysis: ImageData): Promise<Detection> {
  const cv = await loadOpenCv();
  const quads = findQuads(cv, analysis);
  const surfaces = quadsToSurfaces(quads, analysis, detection.scale);
  const objects = suppressOverlaps(surfaces)
    .slice(0, 8)
    .map((s, i) => ({ ...s, id: `object-${i}`, label: `Flat surface ${i + 1}` }));
  return { ...detection, objects };
}
