"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export function useElementSize<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useLayoutEffect(() => {
    if (!el) return;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  const ref = useCallback((node: T | null) => setEl(node), []);
  return [ref, size, el] as const;
}

/** An object URL for a file, revoked when the file changes or the component unmounts. */
export function useObjectUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!blob) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- mirrors an external resource (an object URL) that this effect owns
      setUrl(null);
      return;
    }
    const u = URL.createObjectURL(blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [blob]);
  return url;
}

/**
 * An object URL for SVG markup. A new URL replaces the old one only once the browser has decoded it,
 * so the picture on screen never blinks while a heavier graphic loads.
 */
export function useSvgUrl(svg: string | null): string | null {
  const [url, setUrl] = useState<string | null>(null);
  const current = useRef<string | null>(null);
  useEffect(() => {
    if (!svg) {
      if (current.current) URL.revokeObjectURL(current.current);
      current.current = null;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- mirrors an external resource (an object URL) that this effect owns
      setUrl(null);
      return;
    }
    let cancelled = false;
    const next = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
    const img = new Image();
    img.src = next;
    img.decode().then(
      () => swap(),
      () => swap(),
    );
    function swap() {
      if (cancelled) {
        URL.revokeObjectURL(next);
        return;
      }
      const prev = current.current;
      current.current = next;
      setUrl(next);
      if (prev) setTimeout(() => URL.revokeObjectURL(prev), 1500);
    }
    return () => {
      cancelled = true;
    };
  }, [svg]);
  useEffect(
    () => () => {
      if (current.current) URL.revokeObjectURL(current.current);
    },
    [],
  );
  return url;
}

export function useMediaQuery(query: string): boolean {
  const [match, setMatch] = useState(false);
  useEffect(() => {
    const m = window.matchMedia(query);
    const on = () => setMatch(m.matches);
    on();
    m.addEventListener("change", on);
    return () => m.removeEventListener("change", on);
  }, [query]);
  return match;
}
