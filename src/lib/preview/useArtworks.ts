"use client";

import { useCallback, useEffect, useState } from "react";
import { loadImage } from "./images";

export type ArtworkMap = ReadonlyMap<string, HTMLImageElement>;

/**
 * Loads the artwork images for the given keys (URLs) once each and returns what is
 * ready so far. Failures are remembered in `failed` so the UI can say so.
 */
export function useArtworks(keys: readonly string[]): {
  images: ArtworkMap;
  failed: ReadonlySet<string>;
  /** Hand over an image that was already loaded (so it isn't fetched twice). */
  register: (key: string, image: HTMLImageElement) => void;
} {
  const [images, setImages] = useState<ArtworkMap>(() => new Map());
  const [failed, setFailed] = useState<ReadonlySet<string>>(() => new Set());
  const signature = [...new Set(keys)].sort().join("\n");
  const register = useCallback((key: string, image: HTMLImageElement) => setImages((prev) => (prev.has(key) ? prev : new Map(prev).set(key, image))), []);

  useEffect(() => {
    let cancelled = false;
    for (const key of signature ? signature.split("\n") : []) {
      if (images.has(key) || failed.has(key)) continue;
      loadImage(key).then(
        (img) => {
          if (!cancelled) setImages((prev) => (prev.has(key) ? prev : new Map(prev).set(key, img)));
        },
        () => {
          if (!cancelled) setFailed((prev) => (prev.has(key) ? prev : new Set(prev).add(key)));
        },
      );
    }
    return () => {
      cancelled = true;
    };
    // `images`/`failed` are deliberately left out: they only grow, and re-running on them would re-request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature]);

  return { images, failed, register };
}
