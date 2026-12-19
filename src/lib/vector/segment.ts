/**
 * Stages 3b/4 — region analysis and clean-up on the label map.
 *
 * The label map holds one palette index per pixel (VOID = transparent). Here it is turned into
 * *regions* (connected components), and regions too small to be meaningful are merged into the
 * neighbour they belong with, so the contours that follow trace shapes — not noise.
 */
import { deltaE } from "./color";
import type { Palette } from "./quantize";
import { VOID } from "./quantize";

export interface Components {
  /** Component id per pixel, or -1 for transparent pixels. */
  comp: Int32Array;
  count: number;
  /** Pixel count per component. */
  area: Int32Array;
  /** Palette index per component. */
  label: Uint8Array;
}

/** 4-connected component labelling (two-pass union-find). */
export function labelComponents(labels: Uint8Array, w: number, h: number): Components {
  const n = w * h;
  const comp = new Int32Array(n).fill(-1);
  // A checkerboard makes every pixel its own provisional component, so n + 1 is the worst case.
  const parent = new Int32Array(n + 1);
  let next = 0;
  const find = (x: number) => {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const L = labels[i];
      if (L === VOID) continue;
      const left = x > 0 && labels[i - 1] === L ? comp[i - 1] : -1;
      const up = y > 0 && labels[i - w] === L ? comp[i - w] : -1;
      if (left < 0 && up < 0) {
        parent[next] = next;
        comp[i] = next++;
      } else if (up < 0) {
        comp[i] = left;
      } else if (left < 0) {
        comp[i] = up;
      } else {
        comp[i] = left;
        if (left !== up) {
          const a = find(left);
          const b = find(up);
          if (a !== b) parent[Math.max(a, b)] = Math.min(a, b);
        }
      }
    }
  }
  const remap = new Int32Array(next).fill(-1);
  let count = 0;
  for (let i = 0; i < next; i++) if (find(i) === i) remap[i] = count++;
  const area = new Int32Array(count);
  const label = new Uint8Array(count);
  for (let i = 0; i < n; i++) {
    if (comp[i] < 0) continue;
    const c = remap[find(comp[i])];
    comp[i] = c;
    area[c]++;
    label[c] = labels[i];
  }
  return { comp, count, area, label };
}

interface Adjacency {
  start: Int32Array;
  to: Int32Array;
  len: Int32Array;
  /** Component touches a transparent pixel. */
  voidContact: Uint8Array;
}

function buildAdjacency(comp: Int32Array, w: number, h: number, count: number): Adjacency {
  const pairs = new Map<number, number>();
  const voidContact = new Uint8Array(count);
  let lastKey = -1;
  let run = 0;
  const flush = () => {
    if (lastKey >= 0) pairs.set(lastKey, (pairs.get(lastKey) ?? 0) + run);
    lastKey = -1;
    run = 0;
  };
  const touch = (a: number, b: number) => {
    if (a === b) {
      flush();
      return;
    }
    if (a < 0) {
      voidContact[b] = 1;
      flush();
      return;
    }
    if (b < 0) {
      voidContact[a] = 1;
      flush();
      return;
    }
    const lo = a < b ? a : b;
    const hi = a < b ? b : a;
    const key = lo * count + hi;
    if (key === lastKey) run++;
    else {
      flush();
      lastKey = key;
      run = 1;
    }
  };
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w - 1; x++) touch(comp[y * w + x], comp[y * w + x + 1]);
    flush();
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h - 1; y++) touch(comp[y * w + x], comp[(y + 1) * w + x]);
    flush();
  }
  const deg = new Int32Array(count + 1);
  for (const key of pairs.keys()) {
    deg[Math.floor(key / count)]++;
    deg[key % count]++;
  }
  const start = new Int32Array(count + 1);
  for (let i = 0; i < count; i++) start[i + 1] = start[i] + deg[i];
  const fill = start.slice(0, count);
  const to = new Int32Array(start[count]);
  const len = new Int32Array(start[count]);
  for (const [key, l] of pairs) {
    const a = Math.floor(key / count);
    const b = key % count;
    to[fill[a]] = b;
    len[fill[a]++] = l;
    to[fill[b]] = a;
    len[fill[b]++] = l;
  }
  return { start, to, len, voidContact };
}

const smoothstep = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export interface CleanOptions {
  /** Regions smaller than this (working px²) are merged into a neighbour. */
  minArea: number;
  /** Isolated regions (one neighbour) smaller than this are removed. */
  speckArea: number;
  /** 0–1: protection of small but high-contrast shapes. */
  fine: number;
  /** Upper bound on the number of regions; smallest are merged until it is met. */
  maxFaces: number;
}

/** Removes isolated single pixels that disagree with all four of their neighbours. */
export function removePixelSpecks(labels: Uint8Array, w: number, h: number): number {
  let changed = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const v = labels[i];
      let u = -1;
      let seen = 0;
      let same = true;
      const visit = (j: number) => {
        const l = labels[j];
        seen++;
        if (u === -1) u = l;
        else if (u !== l) same = false;
      };
      if (x > 0) visit(i - 1);
      if (x < w - 1) visit(i + 1);
      if (y > 0) visit(i - w);
      if (y < h - 1) visit(i + w);
      if (seen >= 3 && same && u !== v) {
        labels[i] = u;
        changed++;
      }
    }
  }
  return changed;
}

/** 3×3 majority filter — evens out ragged boundaries of noisy pictures. */
export function majorityFilter(labels: Uint8Array, w: number, h: number, passes: number) {
  const counts = new Uint8Array(256);
  const seen: number[] = [];
  for (let pass = 0; pass < passes; pass++) {
    const src = labels.slice();
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        seen.length = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const v = src[(y + dy) * w + x + dx];
            if (counts[v] === 0) seen.push(v);
            counts[v]++;
          }
        }
        let best = src[y * w + x];
        let bc = 0;
        for (const v of seen) {
          if (counts[v] > bc) {
            bc = counts[v];
            best = v;
          }
          counts[v] = 0;
        }
        if (bc >= 5) labels[y * w + x] = best;
      }
    }
  }
}

/**
 * Merges regions that are too small into the neighbour they most belong with (most similar colour among
 * the neighbours that share the longest border). Isolated specks are removed. Repeats until stable.
 * Returns the number of regions removed.
 */
export function cleanRegions(labels: Uint8Array, w: number, h: number, pal: Palette, opts: CleanOptions, maxPasses = 4): { removed: number; budgetHit: boolean } {
  let removedTotal = 0;
  let budgetHit = false;
  for (let pass = 0; pass < maxPasses; pass++) {
    const cc = labelComponents(labels, w, h);
    if (cc.count === 0) break;
    let minArea = opts.minArea;
    let speckArea = Math.max(opts.speckArea, opts.minArea);
    let fine = opts.fine;
    if (cc.count > opts.maxFaces) {
      budgetHit = true;
      // Over budget: raise the threshold until the region count fits.
      const sorted = Int32Array.from(cc.area).sort();
      const force = sorted[Math.min(sorted.length - 1, cc.count - opts.maxFaces)] + 1;
      minArea = Math.max(minArea, force);
      speckArea = Math.max(speckArea, force);
      fine = 0;
    }
    const limit = Math.max(minArea, speckArea);
    if (limit <= 1) break;

    const adj = buildAdjacency(cc.comp, w, h, cc.count);
    const parent = new Int32Array(cc.count);
    for (let i = 0; i < cc.count; i++) parent[i] = i;
    const area = Float64Array.from(cc.area);
    const find = (x: number) => {
      while (parent[x] !== x) {
        parent[x] = parent[parent[x]];
        x = parent[x];
      }
      return x;
    };

    const order: number[] = [];
    for (let c = 0; c < cc.count; c++) if (cc.area[c] < limit) order.push(c);
    order.sort((a, b) => cc.area[a] - cc.area[b]);

    const repLen = new Map<number, number>();
    const deleted = new Uint8Array(cc.count);
    let changed = 0;
    for (const c of order) {
      if (parent[c] !== c || deleted[c]) continue;
      repLen.clear();
      for (let k = adj.start[c]; k < adj.start[c + 1]; k++) {
        const r = find(adj.to[k]);
        if (r === c) continue;
        repLen.set(r, (repLen.get(r) ?? 0) + adj.len[k]);
      }
      if (repLen.size === 0) {
        // Only transparency (or nothing) around it.
        if (area[c] < speckArea) {
          deleted[c] = 1;
          changed++;
        }
        continue;
      }
      let maxLen = 0;
      for (const l of repLen.values()) if (l > maxLen) maxLen = l;
      let best = -1;
      let bestD = Infinity;
      let bestLen = 0;
      for (const [r, l] of repLen) {
        if (l < maxLen * 0.25) continue;
        const d = deltaE(pal.lab, cc.label[c] * 3, pal.lab, cc.label[r] * 3);
        if (d < bestD - 1e-6 || (Math.abs(d - bestD) <= 1e-6 && l > bestLen)) {
          bestD = d;
          best = r;
          bestLen = l;
        }
      }
      const thr = repLen.size <= 1 ? speckArea : minArea;
      const protect = fine * smoothstep(12, 40, bestD);
      if (area[c] < thr * (1 - 0.85 * protect)) {
        parent[c] = best;
        area[best] += area[c];
        changed++;
      }
    }
    if (changed === 0) break;

    // Relabel pixels of absorbed / deleted regions.
    const target = new Int16Array(cc.count).fill(-2); // -2 untouched, -1 void, ≥0 palette label
    for (let c = 0; c < cc.count; c++) {
      if (deleted[c]) target[c] = VOID;
      else if (parent[c] !== c) target[c] = cc.label[find(c)];
    }
    for (let i = 0; i < w * h; i++) {
      const c = cc.comp[i];
      if (c < 0) continue;
      const t = target[c];
      if (t !== -2) labels[i] = t;
    }
    removedTotal += changed;
  }
  return { removed: removedTotal, budgetHit };
}

/**
 * Makes the background transparent: the colour that dominates the picture's border, plus colours
 * within `tolerance` of it, flood-filled inwards from the border. Returns false if the border has
 * no dominant colour (a busy or full-bleed picture), in which case nothing is changed.
 */
export function removeBackground(labels: Uint8Array, w: number, h: number, pal: Palette, tolerance = 7): boolean {
  const border = new Float64Array(pal.n);
  let total = 0;
  const count = (i: number) => {
    const l = labels[i];
    if (l !== VOID) {
      border[l]++;
      total++;
    }
  };
  for (let x = 0; x < w; x++) {
    count(x);
    count((h - 1) * w + x);
  }
  for (let y = 1; y < h - 1; y++) {
    count(y * w);
    count(y * w + w - 1);
  }
  if (total === 0) return false;
  let bg = 0;
  for (let l = 1; l < pal.n; l++) if (border[l] > border[bg]) bg = l;

  const inBg = new Uint8Array(256);
  let bgBorder = 0;
  for (let l = 0; l < pal.n; l++) {
    if (l === bg || deltaE(pal.lab, l * 3, pal.lab, bg * 3) <= tolerance) {
      inBg[l] = 1;
      bgBorder += border[l];
    }
  }
  // A background is a colour (or a few near-identical shades) that makes up most of the border.
  if (bgBorder / total < 0.5) return false;

  const stack = new Int32Array(w * h);
  let sp = 0;
  const push = (i: number) => {
    const l = labels[i];
    if (l !== VOID && inBg[l]) {
      labels[i] = VOID;
      stack[sp++] = i;
    }
  };
  for (let x = 0; x < w; x++) {
    push(x);
    push((h - 1) * w + x);
  }
  for (let y = 1; y < h - 1; y++) {
    push(y * w);
    push(y * w + w - 1);
  }
  while (sp > 0) {
    const i = stack[--sp];
    const x = i % w;
    const y = (i - x) / w;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (y > 0) push(i - w);
    if (y < h - 1) push(i + w);
  }
  return true;
}
