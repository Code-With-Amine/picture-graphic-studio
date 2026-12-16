"use client";

import type Konva from "konva";
import { useCallback, useEffect, useRef, useState } from "react";
import { Circle, Layer, Line, Stage, Text } from "react-konva";
import {
  clamp,
  degToRad,
  dist,
  flattenQuad,
  keepQuadReachable,
  lerpPoint,
  moveCorner,
  pt,
  quadCentroid,
  quadRotation,
  quadWidth,
  rotateQuad,
  scaleQuad,
  translateQuad,
  type Point,
  type Quad,
} from "@/lib/preview/geometry";
import { renderScene, type RenderInput } from "@/lib/preview/render";
import type { SceneItem } from "@/lib/preview/scene";
import type { Surface } from "@/lib/preview/surfaces";
import type { Photo } from "./types";

export interface Measure {
  a: Point;
  b: Point;
}

interface Props {
  photo: Photo;
  /** Everything needed to draw the composite (items whose artwork has loaded). */
  render: RenderInput;
  items: readonly SceneItem[];
  selectedId: string | null;
  /** false: corner handles resize evenly. true: each corner moves on its own (perspective). */
  perspective: boolean;
  surfaces: readonly Surface[];
  measure: Measure | null;
  describedBy?: string;
  onSelect: (id: string | null) => void;
  onQuadChange: (id: string, quad: Quad) => void;
  onGesture: (phase: "start" | "end") => void;
  onSurface: (surface: Surface) => void;
  onMeasureChange: (m: Measure) => void;
}

type Drag =
  | { kind: "move"; id: string; origin: Point; quad: Quad }
  | { kind: "scale"; id: string; quad: Quad; center: Point; startDistance: number }
  | { kind: "corner"; id: string; quad: Quad; index: number }
  | { kind: "rotate"; id: string; quad: Quad; center: Point; startAngle: number }
  | { kind: "measure"; end: "a" | "b" };

const HANDLE = 10; // screen px
const HIT = "rgba(255,255,255,0.004)"; // nearly invisible, but still hit-testable

/** Snaps a rotation to the nearest right angle when it is within 2°. */
function snapRotation(q: Quad): Quad {
  const r = quadRotation(q);
  const nearest = Math.round(r / (Math.PI / 2)) * (Math.PI / 2);
  return Math.abs(r - nearest) < degToRad(2) ? rotateQuad(q, nearest - r) : q;
}

export function StageView({
  photo,
  render,
  items,
  selectedId,
  perspective,
  surfaces,
  measure,
  describedBy,
  onSelect,
  onQuadChange,
  onGesture,
  onSurface,
  onMeasureChange,
}: Props) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [box, setBox] = useState({ width: 0, maxHeight: 640 });
  const [interacting, setInteracting] = useState(false);

  // Fit the photo into the available width (and most of the viewport's height).
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const measureBox = () => setBox({ width: el.clientWidth, maxHeight: Math.max(320, Math.round(window.innerHeight * 0.74)) });
    measureBox();
    const observer = new ResizeObserver(measureBox);
    observer.observe(el);
    window.addEventListener("resize", measureBox);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", measureBox);
    };
  }, []);

  const fit = box.width ? Math.min(box.width / photo.width, box.maxHeight / photo.height) : 0;
  const viewW = Math.max(1, Math.round(photo.width * fit));
  const viewH = Math.max(1, Math.round(photo.height * fit));

  // Draw the composite. Cheap "draft" quality while the customer is dragging, full quality at rest.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || fit === 0) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scale = Math.min(1, (viewW * dpr) / photo.width);
    const w = Math.max(1, Math.round(photo.width * scale));
    const h = Math.max(1, Math.round(photo.height * scale));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    const frame = requestAnimationFrame(() => renderScene(ctx, render, { scale, quality: interacting ? "draft" : "final" }));
    return () => cancelAnimationFrame(frame);
  }, [render, fit, viewW, photo.width, photo.height, interacting]);

  // ---- gestures -------------------------------------------------------------
  const drag = useRef<Drag | null>(null);
  const latest = useRef({ fit, items, measure, onQuadChange, onMeasureChange, onGesture, photo });
  useEffect(() => {
    latest.current = { fit, items, measure, onQuadChange, onMeasureChange, onGesture, photo };
  });

  const toPhoto = useCallback((ev: { clientX: number; clientY: number }): Point => {
    const rect = wrapRef.current!.getBoundingClientRect();
    const { fit: f } = latest.current;
    return pt((ev.clientX - rect.left) / f, (ev.clientY - rect.top) / f);
  }, []);

  // While a drag is in progress the pointer is tracked on the window, so it keeps working
  // when the finger or mouse leaves the photo. The listeners live exactly as long as the drag.
  useEffect(() => {
    if (!interacting) return;

    const onMove = (ev: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      ev.preventDefault();
      const { photo: ph, onQuadChange: change, onMeasureChange: changeMeasure, measure: m } = latest.current;
      const p = toPhoto(ev);
      switch (d.kind) {
        case "move": {
          change(d.id, keepQuadReachable(translateQuad(d.quad, p.x - d.origin.x, p.y - d.origin.y), ph));
          break;
        }
        case "scale": {
          const factor = clamp(dist(p, d.center) / Math.max(1, d.startDistance), 0.05, 20);
          const next = scaleQuad(d.quad, factor, d.center);
          const w = quadWidth(next);
          if (w >= 12 && w <= ph.width * 3) change(d.id, next);
          break;
        }
        case "corner":
          change(d.id, moveCorner(d.quad, d.index, p));
          break;
        case "rotate": {
          const angle = Math.atan2(p.y - d.center.y, p.x - d.center.x) - d.startAngle;
          change(d.id, snapRotation(rotateQuad(d.quad, angle, d.center)));
          break;
        }
        case "measure":
          if (m) changeMeasure({ ...m, [d.end]: pt(clamp(p.x, 0, ph.width), clamp(p.y, 0, ph.height)) });
          break;
      }
    };

    const finish = () => {
      const d = drag.current;
      drag.current = null;
      setInteracting(false);
      if (d && d.kind !== "measure") latest.current.onGesture("end");
    };

    window.addEventListener("pointermove", onMove, { passive: false });
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
    return () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
    };
  }, [interacting, toPhoto]);

  const begin = (d: Drag, ev: Konva.KonvaEventObject<PointerEvent>) => {
    ev.cancelBubble = true;
    if (drag.current) return;
    drag.current = d;
    if (d.kind !== "measure") latest.current.onGesture("start");
    setInteracting(true);
  };

  const selected = items.find((i) => i.id === selectedId && !i.hidden) ?? null;
  const handleR = HANDLE / Math.max(fit, 0.01);
  const setCursor = (e: Konva.KonvaEventObject<unknown>, cursor: string) => {
    const container = e.target.getStage()?.container();
    if (container) container.style.cursor = cursor;
  };

  return (
    <div ref={wrapRef} className="w-full">
      <div
        className="relative mx-auto overflow-hidden rounded-2xl bg-ink shadow-[0_20px_60px_-24px_rgba(23,25,30,0.5)] ring-1 ring-ink/10"
        // With something on the photo, a finger drag moves it; with nothing on it, a drag scrolls the page.
        style={{ width: viewW, height: viewH, touchAction: items.some((i) => !i.hidden) ? "none" : "pan-y" }}
        role="group"
        aria-label={`Your photo with ${items.length} item${items.length === 1 ? "" : "s"} placed on it`}
        aria-describedby={describedBy}
      >
        <canvas ref={canvasRef} className="absolute inset-0 size-full" role="img" aria-label="Preview of your space with the artwork placed on it" />
        {fit > 0 && (
          <div className="absolute inset-0">
            <Stage
              width={viewW}
              height={viewH}
              scaleX={fit}
              scaleY={fit}
              onPointerDown={(e) => {
                if (e.target === e.target.getStage()) onSelect(null);
              }}
            >
              <Layer>
                {/* Suggested surfaces sit underneath so items stay clickable. */}
                {surfaces.map((s, i) => (
                  <Line
                    key={s.id}
                    points={flattenQuad(s.quad)}
                    closed
                    fill={s.kind === "free" ? "rgba(217,185,120,0.20)" : "rgba(120,150,212,0.22)"}
                    stroke={s.kind === "free" ? "#D9B978" : "#7896D4"}
                    strokeWidth={2}
                    strokeScaleEnabled={false}
                    dash={[8, 6]}
                    onPointerEnter={(e) => setCursor(e, "copy")}
                    onPointerLeave={(e) => setCursor(e, "")}
                    onPointerDown={(e) => {
                      e.cancelBubble = true;
                      onSurface(s);
                    }}
                    name={`surface-${i}`}
                  />
                ))}
                {surfaces.map((s) => {
                  const c = quadCentroid(s.quad);
                  return (
                    <Text
                      key={`label-${s.id}`}
                      x={c.x - 100 / Math.max(fit, 0.01)}
                      y={c.y - 8 / Math.max(fit, 0.01)}
                      width={200 / Math.max(fit, 0.01)}
                      align="center"
                      text={s.label}
                      fontSize={13 / Math.max(fit, 0.01)}
                      fontStyle="bold"
                      fill="#17191E"
                      shadowColor="#F5F1E8"
                      shadowBlur={4}
                      listening={false}
                    />
                  );
                })}

                {/* One invisible hit shape per item, in drawing order. */}
                {items.map((item) =>
                  item.hidden ? null : (
                    <Line
                      key={item.id}
                      points={flattenQuad(item.quad)}
                      closed
                      fill={HIT}
                      onPointerEnter={(e) => setCursor(e, "move")}
                      onPointerLeave={(e) => setCursor(e, "")}
                      onPointerDown={(e) => {
                        onSelect(item.id);
                        begin({ kind: "move", id: item.id, origin: toPhoto(e.evt), quad: item.quad }, e);
                      }}
                    />
                  ),
                )}

                {selected && (
                  <>
                    <Line points={flattenQuad(selected.quad)} closed stroke="#17191E" strokeWidth={4} strokeScaleEnabled={false} listening={false} opacity={0.55} />
                    <Line points={flattenQuad(selected.quad)} closed stroke="#F5F1E8" strokeWidth={2} strokeScaleEnabled={false} listening={false} />

                    {/* rotate handle */}
                    <RotateHandle
                      quad={selected.quad}
                      radius={handleR}
                      fit={fit}
                      bounds={photo}
                      onDown={(e) => {
                        const center = quadCentroid(selected.quad);
                        const p = toPhoto(e.evt);
                        begin({ kind: "rotate", id: selected.id, quad: selected.quad, center, startAngle: Math.atan2(p.y - center.y, p.x - center.x) }, e);
                      }}
                      setCursor={setCursor}
                    />

                    {/* corner handles */}
                    {selected.quad.map((corner, index) => (
                      <Circle
                        key={index}
                        x={corner.x}
                        y={corner.y}
                        radius={handleR}
                        fill={perspective ? "#D9B978" : "#F5F1E8"}
                        stroke="#17191E"
                        strokeWidth={2}
                        strokeScaleEnabled={false}
                        hitStrokeWidth={14}
                        onPointerEnter={(e) => setCursor(e, perspective ? "crosshair" : "nwse-resize")}
                        onPointerLeave={(e) => setCursor(e, "")}
                        onPointerDown={(e) => {
                          if (perspective) begin({ kind: "corner", id: selected.id, quad: selected.quad, index }, e);
                          else {
                            const center = quadCentroid(selected.quad);
                            begin({ kind: "scale", id: selected.id, quad: selected.quad, center, startDistance: dist(corner, center) }, e);
                          }
                        }}
                      />
                    ))}
                  </>
                )}

                {measure && (
                  <>
                    <Line points={[measure.a.x, measure.a.y, measure.b.x, measure.b.y]} stroke="#F5F1E8" strokeWidth={3} strokeScaleEnabled={false} dash={[10, 6]} listening={false} />
                    {(["a", "b"] as const).map((end) => (
                      <Circle
                        key={end}
                        x={measure[end].x}
                        y={measure[end].y}
                        radius={handleR * 1.15}
                        fill="#E78B83"
                        stroke="#17191E"
                        strokeWidth={2}
                        strokeScaleEnabled={false}
                        hitStrokeWidth={16}
                        onPointerEnter={(e) => setCursor(e, "grab")}
                        onPointerLeave={(e) => setCursor(e, "")}
                        onPointerDown={(e) => begin({ kind: "measure", end }, e)}
                      />
                    ))}
                  </>
                )}
              </Layer>
            </Stage>
          </div>
        )}
      </div>
    </div>
  );
}

function RotateHandle({
  quad,
  radius,
  fit,
  bounds,
  onDown,
  setCursor,
}: {
  quad: Quad;
  radius: number;
  fit: number;
  bounds: { width: number; height: number };
  onDown: (e: Konva.KonvaEventObject<PointerEvent>) => void;
  setCursor: (e: Konva.KonvaEventObject<unknown>, cursor: string) => void;
}) {
  const centre = quadCentroid(quad);
  const reach = 34 / Math.max(fit, 0.01);
  // Prefer the top edge; if that would hang outside the photo (and so be unreachable), use another side.
  const sides: [Point, Point][] = [
    [quad[0], quad[1]],
    [quad[3], quad[2]],
    [quad[1], quad[2]],
    [quad[0], quad[3]],
  ];
  const candidates = sides.map(([a, b]) => {
    const from = lerpPoint(a, b, 0.5);
    const away = { x: from.x - centre.x, y: from.y - centre.y };
    const len = Math.hypot(away.x, away.y) || 1;
    const at = pt(from.x + (away.x / len) * reach, from.y + (away.y / len) * reach);
    const margin = radius * 1.4;
    const inside = at.x >= margin && at.y >= margin && at.x <= bounds.width - margin && at.y <= bounds.height - margin;
    return { from, at, inside };
  });
  const pick = candidates.find((c) => c.inside) ?? candidates[0];
  const top = pick.from;
  const handle = pt(clamp(pick.at.x, radius, bounds.width - radius), clamp(pick.at.y, radius, bounds.height - radius));
  return (
    <>
      <Line points={[top.x, top.y, handle.x, handle.y]} stroke="#F5F1E8" strokeWidth={2} strokeScaleEnabled={false} listening={false} />
      <Circle
        x={handle.x}
        y={handle.y}
        radius={radius}
        fill="#7896D4"
        stroke="#17191E"
        strokeWidth={2}
        strokeScaleEnabled={false}
        hitStrokeWidth={14}
        onPointerEnter={(e) => setCursor(e, "grab")}
        onPointerLeave={(e) => setCursor(e, "")}
        onPointerDown={onDown}
      />
    </>
  );
}
