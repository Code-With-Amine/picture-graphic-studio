/**
 * Stage 4 — boundary topology.
 *
 * A raster label map is a planar subdivision: regions ("faces") separated by boundaries. Tracing each
 * colour separately (what most auto-tracers do) draws every shared boundary twice, with different
 * rounding, which is where white slivers and overlaps come from.
 *
 * Here the subdivision is built once, on the grid of pixel *corners*:
 *
 *   • every pixel edge between two different faces is a boundary edge,
 *   • boundary edges link into **chains** that run between junctions (corners where three or more
 *     faces meet) or close on themselves,
 *   • each chain borders exactly two faces (left and right). It is smoothed and curve-fitted ONCE, and
 *     both faces reuse it (one forwards, one reversed) — so neighbours share their boundary exactly,
 *   • faces are then assembled into **loops** by walking half-chains with the face kept on the left.
 *
 * Invariant (checked in tests): for every face, the signed areas of its loops add up to its pixel count.
 */
import { labelComponents } from "./segment";

export const DX = [1, 0, -1, 0];
export const DY = [0, 1, 0, -1];

export interface Topology {
  width: number;
  height: number;
  faceCount: number;
  /** Palette index of each face. */
  faceLabel: Uint8Array;
  faceArea: Int32Array;
  chainCount: number;
  /** chain c owns pts[chainStart[c] .. chainStart[c+1]) — vertex ids y*(w+1)+x, first→last. */
  chainStart: Int32Array;
  pts: Int32Array;
  /** Faces on the left / right of the chain's forward direction (-1 = transparent or outside the picture). */
  chainLeft: Int32Array;
  chainRight: Int32Array;
  /** 1 if the chain is a closed ring with no junction on it (it has no natural start). */
  chainRing: Uint8Array;
  /** Loops: loopFace[i] owns half-chain ids loopHalves[loopStart[i] .. loopStart[i+1]); half id = chain·2 + (0 forward | 1 backward). */
  loopCount: number;
  loopFace: Int32Array;
  loopStart: Int32Array;
  loopHalves: Int32Array;
}

class IntBuilder {
  buf: Int32Array;
  len = 0;
  constructor(cap = 1024) {
    this.buf = new Int32Array(cap);
  }
  push(v: number) {
    if (this.len === this.buf.length) {
      const nb = new Int32Array(this.buf.length * 2);
      nb.set(this.buf);
      this.buf = nb;
    }
    this.buf[this.len++] = v;
  }
  done(): Int32Array {
    return this.buf.slice(0, this.len);
  }
}

export function buildTopology(labels: Uint8Array, w: number, h: number): Topology {
  const cc = labelComponents(labels, w, h);
  const comp = cc.comp;
  const cell = (x: number, y: number) => (x < 0 || y < 0 || x >= w || y >= h ? -1 : comp[y * w + x]);

  const W1 = w + 1;
  const hLen = (h + 1) * w;
  const vLen = h * W1;
  // bit 0 = boundary edge, bit 1 = visited by the tracer
  const E = new Uint8Array(hLen + vLen);
  for (let y = 0; y <= h; y++) {
    for (let x = 0; x < w; x++) {
      const up = y > 0 ? comp[(y - 1) * w + x] : -1;
      const dn = y < h ? comp[y * w + x] : -1;
      if (up !== dn) E[y * w + x] = 1;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x <= w; x++) {
      const lf = x > 0 ? comp[y * w + x - 1] : -1;
      const rt = x < w ? comp[y * w + x] : -1;
      if (lf !== rt) E[hLen + y * W1 + x] = 1;
    }
  }

  /** Index into E of the edge leaving vertex (x,y) in direction d, or -1 if there is none inside the grid. */
  const eIdx = (x: number, y: number, d: number): number => {
    switch (d) {
      case 0:
        return x < w ? y * w + x : -1;
      case 1:
        return y < h ? hLen + y * W1 + x : -1;
      case 2:
        return x > 0 ? y * w + x - 1 : -1;
      default:
        return y > 0 ? hLen + (y - 1) * W1 + x : -1;
    }
  };
  const isB = (x: number, y: number, d: number) => {
    const i = eIdx(x, y, d);
    return i >= 0 && (E[i] & 1) === 1;
  };
  const degree = (x: number, y: number) => (isB(x, y, 0) ? 1 : 0) + (isB(x, y, 1) ? 1 : 0) + (isB(x, y, 2) ? 1 : 0) + (isB(x, y, 3) ? 1 : 0);

  // Faces on the left / right of the edge leaving (x,y) in direction d.
  const leftOf = (x: number, y: number, d: number) => {
    switch (d) {
      case 0:
        return cell(x, y - 1);
      case 1:
        return cell(x, y);
      case 2:
        return cell(x - 1, y);
      default:
        return cell(x - 1, y - 1);
    }
  };
  const rightOf = (x: number, y: number, d: number) => {
    switch (d) {
      case 0:
        return cell(x, y);
      case 1:
        return cell(x - 1, y);
      case 2:
        return cell(x - 1, y - 1);
      default:
        return cell(x, y - 1);
    }
  };

  const ptsB = new IntBuilder(1 << 16);
  const startB = new IntBuilder(1 << 12);
  const leftB = new IntBuilder(1 << 12);
  const rightB = new IntBuilder(1 << 12);
  const ringB = new IntBuilder(1 << 12);
  const dirFirstB = new IntBuilder(1 << 12);
  const dirLastB = new IntBuilder(1 << 12);

  const trace = (sx: number, sy: number, d0: number, ring: boolean) => {
    startB.push(ptsB.len);
    leftB.push(leftOf(sx, sy, d0));
    rightB.push(rightOf(sx, sy, d0));
    ringB.push(ring ? 1 : 0);
    dirFirstB.push(d0);
    ptsB.push(sy * W1 + sx);
    let x = sx;
    let y = sy;
    let d = d0;
    for (;;) {
      E[eIdx(x, y, d)] |= 2;
      x += DX[d];
      y += DY[d];
      ptsB.push(y * W1 + x);
      if (ring) {
        if (x === sx && y === sy) break;
      } else if (degree(x, y) >= 3) {
        break;
      }
      const back = (d + 2) & 3;
      let nd = -1;
      for (let k = 0; k < 4; k++) {
        if (k !== back && isB(x, y, k)) {
          nd = k;
          break;
        }
      }
      if (nd < 0) break; // cannot happen on a valid subdivision
      d = nd;
    }
    dirLastB.push(d);
  };

  // 1. chains that start at a junction
  for (let y = 0; y <= h; y++) {
    for (let x = 0; x <= w; x++) {
      let deg = 0;
      let mask = 0;
      for (let d = 0; d < 4; d++) {
        if (isB(x, y, d)) {
          deg++;
          mask |= 1 << d;
        }
      }
      if (deg < 3) continue;
      for (let d = 0; d < 4; d++) {
        if (!(mask & (1 << d))) continue;
        if (E[eIdx(x, y, d)] & 2) continue;
        trace(x, y, d, false);
      }
    }
  }
  // 2. whatever is left are closed rings with no junction on them
  for (let i = 0; i < hLen + vLen; i++) {
    if ((E[i] & 3) !== 1) continue;
    if (i < hLen) {
      const x = i % w;
      const y = (i - x) / w;
      trace(x, y, 0, true);
    } else {
      const j = i - hLen;
      const x = j % W1;
      const y = (j - x) / W1;
      trace(x, y, 1, true);
    }
  }

  const chainCount = startB.len;
  startB.push(ptsB.len);
  const chainStart = startB.done();
  const pts = ptsB.done();
  const chainLeft = leftB.done();
  const chainRight = rightB.done();
  const chainRing = Uint8Array.from(ringB.done());
  const dirFirst = dirFirstB.done();
  const dirLast = dirLastB.done();

  // Half-chain start lookup: (vertex, outgoing direction) → half id.
  const startMap = new Map<number, number>();
  for (let c = 0; c < chainCount; c++) {
    const first = pts[chainStart[c]];
    const last = pts[chainStart[c + 1] - 1];
    startMap.set(first * 4 + dirFirst[c], c * 2);
    startMap.set(last * 4 + ((dirLast[c] + 2) & 3), c * 2 + 1);
  }

  const halfFace = (hf: number) => ((hf & 1) === 0 ? chainLeft[hf >> 1] : chainRight[hf >> 1]);

  const nextHalf = (hf: number): number => {
    const c = hf >> 1;
    const fwd = (hf & 1) === 0;
    const v = fwd ? pts[chainStart[c + 1] - 1] : pts[chainStart[c]];
    const arrive = fwd ? dirLast[c] : (dirFirst[c] + 2) & 3;
    const F = halfFace(hf);
    const vx = v % W1;
    const vy = (v - vx) / W1;
    const hx = DX[arrive];
    const hy = DY[arrive];
    const lx = hy;
    const ly = -hx;
    const at = (sx: number, sy: number) => cell(vx + (sx > 0 ? 0 : -1), vy + (sy > 0 ? 0 : -1));
    const AL = at(hx + lx, hy + ly);
    const AR = at(hx - lx, hy - ly);
    let out: number;
    if (AL !== F) out = (arrive + 3) & 3; // turn left
    else if (AR === F) out = (arrive + 1) & 3; // turn right
    else out = arrive; // straight on
    const nx = startMap.get(v * 4 + out);
    if (nx === undefined) throw new Error(`Topology error: no boundary leaves vertex ${vx},${vy} towards ${out}`);
    return nx;
  };

  // Loops
  const used = new Uint8Array(chainCount * 2);
  const loopFaceB = new IntBuilder(1 << 10);
  const loopStartB = new IntBuilder(1 << 10);
  const loopHalvesB = new IntBuilder(1 << 12);
  for (let hf = 0; hf < chainCount * 2; hf++) {
    if (used[hf]) continue;
    const F = halfFace(hf);
    if (F < 0) {
      used[hf] = 1; // the other side is the picture's outside / transparent: not a drawn face
      continue;
    }
    loopStartB.push(loopHalvesB.len);
    loopFaceB.push(F);
    let cur = hf;
    let guard = 0;
    do {
      used[cur] = 1;
      loopHalvesB.push(cur);
      cur = nextHalf(cur);
      if (++guard > chainCount * 2 + 2) throw new Error("Topology error: loop does not close");
    } while (cur !== hf);
  }
  const loopCount = loopFaceB.len;
  loopStartB.push(loopHalvesB.len);

  return {
    width: w,
    height: h,
    faceCount: cc.count,
    faceLabel: cc.label,
    faceArea: cc.area,
    chainCount,
    chainStart,
    pts,
    chainLeft,
    chainRight,
    chainRing,
    loopCount,
    loopFace: loopFaceB.done(),
    loopStart: loopStartB.done(),
    loopHalves: loopHalvesB.done(),
  };
}

/** Signed area of a loop on the raw pixel-corner polyline (positive for an outer loop, negative for a hole). */
export function rawLoopArea(t: Topology, loop: number): number {
  const W1 = t.width + 1;
  let area2 = 0;
  for (let k = t.loopStart[loop]; k < t.loopStart[loop + 1]; k++) {
    const hf = t.loopHalves[k];
    const c = hf >> 1;
    const a = t.chainStart[c];
    const b = t.chainStart[c + 1];
    const fwd = (hf & 1) === 0;
    for (let i = 0; i < b - a - 1; i++) {
      const p = t.pts[fwd ? a + i : b - 1 - i];
      const q = t.pts[fwd ? a + i + 1 : b - 2 - i];
      const px = p % W1;
      const py = (p - px) / W1;
      const qx = q % W1;
      const qy = (q - qx) / W1;
      area2 += px * qy - qx * py;
    }
  }
  return -area2 / 2;
}
