"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * Sets --mx and --my (−1 … 1) on its element from the pointer position, so layers inside can
 * respond with CSS (e.g. `translate: calc(var(--mx, 0) * 12px) …`). Using the separate `translate`
 * property keeps it independent from any scroll-driven `transform` animation on the same layer.
 * Fine pointers only, never with reduced motion, and at most one style write per frame.
 */
export function PointerField({ children, className = "" }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fine = window.matchMedia("(pointer: fine)");
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    let raf = 0;
    let x = 0;
    let y = 0;
    const write = () => {
      raf = 0;
      el.style.setProperty("--mx", x.toFixed(3));
      el.style.setProperty("--my", y.toFixed(3));
    };
    const onMove = (e: PointerEvent) => {
      if (!fine.matches || reduce.matches) return;
      x = (e.clientX / window.innerWidth) * 2 - 1;
      y = (e.clientY / window.innerHeight) * 2 - 1;
      if (!raf) raf = requestAnimationFrame(write);
    };
    window.addEventListener("pointermove", onMove, { passive: true });
    return () => {
      window.removeEventListener("pointermove", onMove);
      cancelAnimationFrame(raf);
    };
  }, []);

  return (
    <div ref={ref} className={className}>
      {children}
    </div>
  );
}
