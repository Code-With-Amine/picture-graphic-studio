"use client";

import { useEffect, useRef, useState } from "react";
import type { OrbRenderer, OrbVariant } from "@/lib/orb/renderer";

/**
 * The StreamSphere orb (see lib/orb/renderer). Decorative, so it is hidden from assistive tech.
 *
 * Cost control: nothing is created until the orb is near the viewport and the page has loaded
 * (so the orb at the bottom of the page costs nothing while you read the top), it renders only
 * while on screen and the tab is visible, and it settles to a still frame a few seconds after
 * the last scroll or pointer movement. With prefers-reduced-motion it draws one still frame and never
 * animates. Until WebGL is ready — or where it is unavailable — a CSS pearl sphere stands in, in
 * the same place and size, so nothing pops or shifts.
 */
/** `className` must position and size the orb (e.g. "absolute inset-0" or "relative size-full"). */
export function Orb({ variant = "hero", className = "relative size-full" }: { variant?: OrbVariant; className?: string }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    if (!wrap || !canvas) return;

    let renderer: OrbRenderer | null = null;
    let disposed = false;
    let raf = 0;
    let visible = false;
    let lastInput = performance.now();
    let clock = 0;
    let lastTs = 0;
    const cur = { spin: 0, tx: 0, ty: 0, lift: 0 };
    const target = { spin: 0, tx: 0, ty: 0, lift: 0 };
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const finePointer = window.matchMedia("(pointer: fine)");

    const measureScroll = () => {
      const r = wrap.getBoundingClientRect();
      const vh = window.innerHeight || 1;
      // 0 while the orb's centre is at the bottom of the viewport, 1 once it reaches the top.
      const p = Math.min(1, Math.max(0, (vh - (r.top + r.height / 2)) / vh));
      target.spin = p * Math.PI * 1.15;
      target.lift = (p - 0.5) * 0.3;
    };

    const frame = (ts: number) => {
      raf = 0;
      if (!renderer || disposed) return;
      const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 1 / 60;
      lastTs = ts;
      clock += dt;
      const k = 1 - Math.pow(0.002, dt); // frame-rate independent easing
      cur.spin += (target.spin - cur.spin) * k;
      cur.tx += (target.tx - cur.tx) * k;
      cur.ty += (target.ty - cur.ty) * k;
      cur.lift += (target.lift - cur.lift) * k;
      renderer.render({ time: clock, spin: cur.spin, tiltX: cur.tx, tiltY: cur.ty, lift: cur.lift });
      const settled = Math.abs(target.spin - cur.spin) + Math.abs(target.tx - cur.tx) + Math.abs(target.ty - cur.ty) + Math.abs(target.lift - cur.lift) < 0.003;
      const idle = ts - lastInput > 6000;
      if (visible && !document.hidden && !(idle && settled)) raf = requestAnimationFrame(frame);
      else lastTs = 0;
    };

    const wake = () => {
      if (!raf && renderer && visible && !reduce.matches && !document.hidden) raf = requestAnimationFrame(frame);
    };

    const renderStill = () => {
      if (!renderer) return;
      measureScroll();
      cur.spin = target.spin;
      cur.lift = target.lift;
      renderer.render({ time: 5, spin: cur.spin, tiltX: 0, tiltY: 0, lift: cur.lift });
    };

    const sizeTo = () => {
      if (!renderer) return;
      const r = wrap.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 768 ? 1.5 : 1.75);
      renderer.resize(r.width, r.height, dpr);
      if (reduce.matches) renderStill();
      else {
        // Resizing clears the canvas: draw straight away, then let the loop take over.
        renderer.render({ time: clock, spin: cur.spin, tiltX: cur.tx, tiltY: cur.ty, lift: cur.lift });
        lastInput = performance.now();
        wake();
      }
    };

    const onScroll = () => {
      if (reduce.matches) return;
      lastInput = performance.now();
      measureScroll();
      wake();
    };
    const onPointer = (e: PointerEvent) => {
      if (!finePointer.matches || reduce.matches) return;
      lastInput = performance.now();
      target.ty = (e.clientX / window.innerWidth - 0.5) * 0.36;
      target.tx = (e.clientY / window.innerHeight - 0.5) * 0.2;
      wake();
    };
    const onVisibility = () => {
      if (!document.hidden) {
        lastInput = performance.now();
        wake();
      }
    };
    const onLost = (e: Event) => {
      e.preventDefault();
      cancelAnimationFrame(raf);
      raf = 0;
      renderer = null;
      setReady(false);
    };

    let started = false;
    let handle: number | undefined;
    const ric = window.requestIdleCallback as ((cb: () => void, o?: { timeout: number }) => number) | undefined;
    // The orb is an enhancement: let the page paint, load and settle first.
    const go = () => {
      handle = ric ? ric(() => void start(), { timeout: 1500 }) : window.setTimeout(() => void start(), 250);
    };
    const schedule = () => {
      if (document.readyState === "complete") go();
      else window.addEventListener("load", go, { once: true });
    };

    const io = new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        if (!visible) return;
        if (!started) {
          started = true;
          schedule();
          return;
        }
        measureScroll();
        lastInput = performance.now();
        wake();
      },
      { rootMargin: "200px 0px" },
    );
    const ro = new ResizeObserver(sizeTo);

    const start = async () => {
      const { createOrbRenderer } = await import("@/lib/orb/renderer");
      if (disposed) return;
      renderer = createOrbRenderer(canvas, variant);
      if (!renderer) return; // no WebGL: the CSS sphere stays
      measureScroll();
      cur.spin = target.spin;
      cur.lift = target.lift;
      sizeTo();
      setReady(true);
      ro.observe(wrap);
      window.addEventListener("scroll", onScroll, { passive: true });
      window.addEventListener("pointermove", onPointer, { passive: true });
      document.addEventListener("visibilitychange", onVisibility);
      canvas.addEventListener("webglcontextlost", onLost);
    };

    io.observe(wrap);

    return () => {
      disposed = true;
      window.removeEventListener("load", go);
      if (handle !== undefined) {
        if (ric) window.cancelIdleCallback(handle);
        else window.clearTimeout(handle);
      }
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextlost", onLost);
      renderer?.dispose();
      renderer = null;
    };
  }, [variant]);

  return (
    <div ref={wrapRef} className={className} aria-hidden="true">
      <OrbFallback className={`transition-opacity duration-700 ${ready ? "opacity-0" : "opacity-100"}`} />
      <canvas ref={canvasRef} className={`absolute inset-0 size-full transition-opacity duration-1000 ${ready ? "opacity-100" : "opacity-0"}`} />
    </div>
  );
}

/** A CSS mother-of-pearl sphere with a gold orbit: the orb's stand-in, sized to match it. */
export function OrbFallback({ className = "" }: { className?: string }) {
  return (
    <div className={`pointer-events-none absolute inset-0 ${className}`}>
      <div
        className="absolute left-1/2 top-1/2 aspect-square w-[45%] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          background:
            "radial-gradient(circle at 33% 27%, rgb(255 255 255 / 0.95) 0 4%, rgb(255 255 255 / 0) 13%), conic-gradient(from 210deg, #f2b8b1, #c9b6f0, #9fb8e8, #a9e0d2, #ead08f, #f2b8b1)",
          WebkitMask: "radial-gradient(circle, rgb(0 0 0 / 0.14) 44%, rgb(0 0 0 / 0.75) 64%, #000 70.5%, transparent 71%)",
          mask: "radial-gradient(circle, rgb(0 0 0 / 0.14) 44%, rgb(0 0 0 / 0.75) 64%, #000 70.5%, transparent 71%)",
        }}
      />
      <svg className="absolute inset-0 size-full" viewBox="0 0 100 100" fill="none">
        <ellipse cx="50" cy="50" rx="44" ry="12.5" transform="rotate(-27 50 50)" stroke="#D9B978" strokeWidth="0.75" />
        <ellipse cx="50" cy="50" rx="36" ry="10" transform="rotate(22 50 50)" stroke="#fff" strokeOpacity="0.85" strokeWidth="3.2" />
      </svg>
    </div>
  );
}
