/**
 * The Creator Studio demo pair: one small landscape drawn twice — as the rough, pixelated
 * "original" (sampled from the same shapes into a coarse grid with a little compression noise) and
 * as the clean vector it becomes. Both are generated here, deterministically, on the server.
 */

const INK = "#17191E";
const PAPER = "#F5F1E8";
const GOLD = "#D9B978";
const GOLD_DEEP = "#C9A35F";
const BLUSH = "#E78B83";

const h1 = (x: number) => 60 + 5 * Math.sin(x * 0.055 + 0.8);
const h2 = (x: number) => 72 + 4 * Math.sin(x * 0.07 + 2.4);

function hexToRgb(h: string): [number, number, number] {
  const n = parseInt(h.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a: string, b: string, t: number): [number, number, number] {
  const A = hexToRgb(a), B = hexToRgb(b);
  return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t];
}

function colorAt(x: number, y: number): [number, number, number] {
  if (y >= 84) return hexToRgb(PAPER);
  if (((x - 22) / 4.6) ** 2 + ((y - 63) / 14) ** 2 <= 1) return hexToRgb(INK);
  if (y >= h2(x)) return hexToRgb(GOLD_DEEP);
  if (y >= h1(x)) return hexToRgb(GOLD);
  if ((x - 66) ** 2 + (y - 38) ** 2 <= 15 ** 2) return hexToRgb(BLUSH);
  return mix("#DAE4F5", "#F6D3CE", Math.min(1, y / 66));
}

/** A tiny deterministic hash, so the "noise" is identical on every render. */
function noise(i: number, j: number) {
  const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

const CELLS = 16;

export function PixelScene() {
  const size = 100 / CELLS;
  const cells: { x: number; y: number; fill: string }[] = [];
  for (let j = 0; j < CELLS; j++)
    for (let i = 0; i < CELLS; i++) {
      // Average four samples per cell (what downscaling does), then add a little JPEG grit.
      let r = 0, g = 0, b = 0;
      for (const [dx, dy] of [[0.25, 0.25], [0.75, 0.25], [0.25, 0.75], [0.75, 0.75]] as const) {
        const c = colorAt((i + dx) * size, (j + dy) * size);
        r += c[0];
        g += c[1];
        b += c[2];
      }
      const grit = (noise(i, j) - 0.5) * 18;
      const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v / 4 + grit)));
      cells.push({ x: i * size, y: j * size, fill: `rgb(${ch(r)} ${ch(g)} ${ch(b)})` });
    }
  return (
    <svg viewBox="0 0 100 100" className="size-full" shapeRendering="crispEdges" aria-hidden="true" focusable="false">
      {cells.map((c) => (
        <rect key={`${c.x}-${c.y}`} x={c.x} y={c.y} width={size + 0.05} height={size + 0.05} fill={c.fill} />
      ))}
    </svg>
  );
}

function hillPath(fn: (x: number) => number) {
  let d = `M0 ${fn(0).toFixed(2)}`;
  for (let x = 2; x <= 100; x += 2) d += ` L${x} ${fn(x).toFixed(2)}`;
  return `${d} L100 100 L0 100Z`;
}

export function VectorScene() {
  return (
    <svg viewBox="0 0 100 100" className="size-full" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id="vd-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#DAE4F5" />
          <stop offset="0.66" stopColor="#F6D3CE" />
        </linearGradient>
      </defs>
      <rect width="100" height="100" fill="url(#vd-sky)" />
      <circle cx="66" cy="38" r="15" fill={BLUSH} />
      <path d={hillPath(h1)} fill={GOLD} />
      <path d={hillPath(h2)} fill={GOLD_DEEP} />
      <rect y="84" width="100" height="16" fill={PAPER} />
      <path d="M0 84 H100" stroke={INK} strokeWidth="0.5" />
      <ellipse cx="22" cy="63" rx="4.6" ry="14" fill={INK} />
      <path d="M22 77 V84" stroke={INK} strokeWidth="0.9" />
      <path d="M33 24 l2.6 -1.8 l2.6 1.8 M40 19 l2 -1.4 l2 1.4" fill="none" stroke={INK} strokeWidth="0.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
