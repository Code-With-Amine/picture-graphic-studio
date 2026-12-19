/**
 * Debug helper (not part of the regular suite): crops and magnifies part of an output SVG.
 *
 *   CROP="complex,280,470,120,80,6" npx vitest run tests/vector/debug.test.ts
 *   (fixture id, x, y, w, h in 1000-unit canvas coordinates, magnification)
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { it } from "vitest";
import { OUT_DIR, renderSvg, writePng, type Rgba } from "./harness";

it("crop", () => {
  const spec = process.env.CROP;
  if (!spec) return;
  const [id, x, y, w, h, z] = spec.split(",");
  const X = +x;
  const Y = +y;
  const W = +w;
  const H = +h;
  const Z = +z;
  const svg = readFileSync(join(OUT_DIR, `out-${id}.svg`), "utf8");
  const vb = /viewBox="0 0 (\d+) (\d+)"/.exec(svg)!;
  const nativeW = +vb[1];
  const full = renderSvg(svg, Math.round(nativeW * Z));
  const k = full.width / nativeW;
  const cx = Math.round(X * k);
  const cy = Math.round(Y * k);
  const cw = Math.round(W * k);
  const ch = Math.round(H * k);
  const data = new Uint8ClampedArray(cw * ch * 4);
  for (let j = 0; j < ch; j++) for (let i = 0; i < cw; i++) for (let c = 0; c < 4; c++) data[(j * cw + i) * 4 + c] = full.data[((cy + j) * full.width + cx + i) * 4 + c];
  const out: Rgba = { width: cw, height: ch, data };
  writePng(`crop-${id}.png`, out);
});
