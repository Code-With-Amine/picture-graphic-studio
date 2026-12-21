/**
 * Exact Euclidean distance transform (Felzenszwalb & Huttenlocher), O(n). It is the engine behind
 * every outline offset: the distance field of a mask, thresholded or contoured at a level, IS the
 * mask grown by that distance, with round corners and no polygon-offset edge cases.
 */

const INF = 1e20;

/**
 * For every pixel, the distance (in pixels) to the nearest pixel where `feature[i] === 1`.
 * Pixels that are features themselves get 0. When there is no feature at all, every pixel gets a
 * large number.
 */
export function distanceToFeatures(feature: Uint8Array, w: number, h: number): Float32Array {
  const n = w * h;
  const f = new Float32Array(n);
  for (let i = 0; i < n; i++) f[i] = feature[i] ? 0 : INF;
  const m = Math.max(w, h);
  const d = new Float32Array(m);
  const v = new Int32Array(m);
  const z = new Float32Array(m + 1);

  // columns
  for (let x = 0; x < w; x++) {
    pass(f, x, w, h, d, v, z);
  }
  // rows
  for (let y = 0; y < h; y++) {
    pass(f, y * w, 1, w, d, v, z);
  }
  for (let i = 0; i < n; i++) f[i] = f[i] >= INF / 2 ? 1e6 : Math.sqrt(f[i]);
  return f;
}

/** One 1-D lower-envelope pass over `len` samples starting at `base`, `stride` apart. */
function pass(f: Float32Array, base: number, stride: number, len: number, d: Float32Array, v: Int32Array, z: Float32Array) {
  let k = 0;
  v[0] = 0;
  z[0] = -INF;
  z[1] = INF;
  for (let q = 1; q < len; q++) {
    const fq = f[base + q * stride] + q * q;
    let s: number;
    for (;;) {
      const p = v[k];
      s = (fq - (f[base + p * stride] + p * p)) / (2 * q - 2 * p);
      if (s <= z[k]) {
        k--;
        if (k < 0) {
          k = 0;
          break;
        }
      } else break;
    }
    k++;
    v[k] = q;
    z[k] = s;
    z[k + 1] = INF;
  }
  k = 0;
  for (let q = 0; q < len; q++) {
    while (z[k + 1] < q) k++;
    const dq = q - v[k];
    d[q] = dq * dq + f[base + v[k] * stride];
  }
  for (let q = 0; q < len; q++) f[base + q * stride] = d[q];
}

/**
 * Signed distance to the boundary of a binary mask, in pixels: negative inside, positive outside,
 * 0 exactly on the boundary (half-way between an inside and an outside pixel centre).
 */
export function signedDistance(mask: Uint8Array, w: number, h: number): Float32Array {
  const n = w * h;
  const outside = new Uint8Array(n);
  for (let i = 0; i < n; i++) outside[i] = mask[i] ? 0 : 1;
  const dIn = distanceToFeatures(outside, w, h); // inside pixels: distance to the nearest outside pixel
  const dOut = distanceToFeatures(mask, w, h); // outside pixels: distance to the nearest inside pixel
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = mask[i] ? -(dIn[i] - 0.5) : dOut[i] - 0.5;
  return out;
}

/** Separable Gaussian blur of a float field, in place semantics (returns a new array). */
export function blurField(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  if (sigma <= 0) return src;
  const r = Math.max(1, Math.ceil(sigma * 3));
  const k = new Float32Array(2 * r + 1);
  let sum = 0;
  for (let i = -r; i <= r; i++) {
    const v = Math.exp(-(i * i) / (2 * sigma * sigma));
    k[i + r] = v;
    sum += v;
  }
  for (let i = 0; i < k.length; i++) k[i] /= sum;
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let i = -r; i <= r; i++) {
        const xx = x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i;
        acc += src[row + xx] * k[i + r];
      }
      tmp[row + x] = acc;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let acc = 0;
      for (let i = -r; i <= r; i++) {
        const yy = y + i < 0 ? 0 : y + i >= h ? h - 1 : y + i;
        acc += tmp[yy * w + x] * k[i + r];
      }
      out[y * w + x] = acc;
    }
  }
  return out;
}
