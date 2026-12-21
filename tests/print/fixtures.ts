/**
 * Synthetic artwork for the print tests, rendered by resvg (anti-aliased, transparent background),
 * so the outline code is tested on what real PNG cut-outs look like — soft edges included.
 */
import { renderSvg, type Rgba } from "../vector/harness";

const svg = (w: number, h: number, inner: string) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${inner}</svg>`;

export const circleArt = (px = 800): Rgba =>
  renderSvg(svg(1000, 1000, `<circle cx="500" cy="500" r="400" fill="#d94b2b"/><circle cx="380" cy="420" r="60" fill="#fff"/>`), px);

export const squareArt = (px = 800): Rgba => renderSvg(svg(1000, 1000, `<rect x="0" y="0" width="1000" height="1000" fill="#2b6ed9"/>`), px);

export const starArt = (px = 800): Rgba => {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 470 : 190;
    const a = (-90 + i * 36) * (Math.PI / 180);
    pts.push(`${(500 + r * Math.cos(a)).toFixed(1)},${(500 + r * Math.sin(a)).toFixed(1)}`);
  }
  return renderSvg(svg(1000, 1000, `<polygon points="${pts.join(" ")}" fill="#e8b923"/>`), px);
};

/** A character-like silhouette: round head, two ears, body, a thin curled tail, an arm with a gap under it. */
export const characterArt = (px = 1000): Rgba =>
  renderSvg(
    svg(
      1000,
      1000,
      `<g fill="#6b3fa0">
        <circle cx="500" cy="300" r="190"/>
        <ellipse cx="330" cy="130" rx="55" ry="110" transform="rotate(-18 330 130)"/>
        <ellipse cx="670" cy="130" rx="55" ry="110" transform="rotate(18 670 130)"/>
        <path d="M330 470 Q500 420 670 470 L720 830 Q500 900 280 830 Z"/>
        <path d="M720 560 Q900 540 930 700 Q920 770 860 760 Q880 660 760 650 Z"/>
      </g>
      <path d="M300 800 C140 820 120 960 260 960 C380 960 330 870 250 900" fill="none" stroke="#6b3fa0" stroke-width="26" stroke-linecap="round"/>
      <circle cx="440" cy="290" r="30" fill="#fff"/><circle cx="560" cy="290" r="30" fill="#fff"/>`,
    ),
    px,
  );

/** Two discs `gap` (in 1000-unit space) apart, side by side. */
export const twoBlobsArt = (gap: number, px = 1000): Rgba => {
  const r = 150;
  const total = 2 * r * 2 + gap;
  const x0 = (1000 - total) / 2;
  return renderSvg(svg(1000, 1000, `<circle cx="${x0 + r}" cy="500" r="${r}" fill="#2a9d8f"/><circle cx="${x0 + 3 * r + gap}" cy="500" r="${r}" fill="#2a9d8f"/>`), px);
};

export const ringArt = (px = 800): Rgba =>
  renderSvg(svg(1000, 1000, `<path fill-rule="evenodd" fill="#c0392b" d="M500 60a440 440 0 1 0 0.01 0Z M500 260a240 240 0 1 1 -0.01 0Z"/>`), px);

/** A disc plus a tiny dust speck far away. */
export const speckArt = (px = 1000): Rgba =>
  renderSvg(svg(1000, 1000, `<circle cx="500" cy="500" r="300" fill="#444"/><rect x="40" y="40" width="6" height="6" fill="#444"/>`), px);

/** Flat opaque photo-like picture (no transparency at all). */
export function opaquePhoto(w = 400, h = 300): Rgba {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      data[i] = (x / w) * 255;
      data[i + 1] = (y / h) * 255;
      data[i + 2] = 128 + 60 * Math.sin((x + y) / 20);
      data[i + 3] = 255;
    }
  }
  return { width: w, height: h, data };
}

/** A long, thin bar (a "ruler" sticker): 10:1. */
export const barArt = (px = 1200): Rgba => renderSvg(svg(1000, 100, `<rect x="0" y="0" width="1000" height="100" rx="30" fill="#1d3557"/>`), px);

/** The same five-pointed star as `starArt`, as vector markup in the engine's SVG subset (1000 × 1000 units). */
export function starVectorInner(): { inner: string; width: number; height: number } {
  const pts: string[] = [];
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? 470 : 190;
    const a = (-90 + i * 36) * (Math.PI / 180);
    pts.push(`${(500 + r * Math.cos(a)).toFixed(1)} ${(500 + r * Math.sin(a)).toFixed(1)}`);
  }
  return { inner: `<g id="c1-e8b923" fill="#e8b923" fill-rule="evenodd"><path d="M${pts.join(" L")} Z"/></g>`, width: 1000, height: 1000 };
}
