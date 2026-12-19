/**
 * The StreamSphere orb — the logo's sphere-and-orbit, built in light: an iridescent glass sphere,
 * a flowing glass ribbon (the "stream") and a soft-gold orbit ring with a small coral satellite.
 *
 * Plain WebGL 1 with no dependencies: three procedural meshes and one shader. The iridescence is
 * thin-film interference (the physics of a soap film), so colours shift with the viewing angle
 * instead of being painted on. Lighting is a warm, procedural studio environment built from the
 * brand palette — there are no textures or downloaded assets.
 *
 * Draw order handles the transparency: everything behind the sphere's centre plane, then the
 * sphere (inside, then outside), then everything in front of it.
 */

export type OrbVariant = "hero" | "finale";

export interface OrbFrame {
  /** Animation clock in seconds (only advances while the orb is on screen and in motion). */
  time: number;
  /** Extra rotation from scrolling, in radians. */
  spin: number;
  /** Pointer tilt, in radians. */
  tiltX: number;
  tiltY: number;
  /** Vertical offset of the whole composition, in scene units. */
  lift: number;
}

export interface OrbRenderer {
  resize(cssWidth: number, cssHeight: number, dpr: number): void;
  render(frame: OrbFrame): void;
  dispose(): void;
}

type Vec3 = [number, number, number];
type Mat4 = Float32Array;

/* ---------- tiny linear algebra (column-major, like WebGL) ---------- */
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mulS = (a: Vec3, s: number): Vec3 => [a[0] * s, a[1] * s, a[2] * s];
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = (a: Vec3): Vec3 => mulS(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));

function mat(): Mat4 {
  const m = new Float32Array(16);
  m[0] = m[5] = m[10] = m[15] = 1;
  return m;
}
function mul(a: Mat4, b: Mat4): Mat4 {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++)
    for (let r = 0; r < 4; r++) o[c * 4 + r] = a[r] * b[c * 4] + a[4 + r] * b[c * 4 + 1] + a[8 + r] * b[c * 4 + 2] + a[12 + r] * b[c * 4 + 3];
  return o;
}
function chain(...ms: Mat4[]): Mat4 {
  return ms.reduce((acc, m) => mul(acc, m));
}
function translate(x: number, y: number, z: number): Mat4 {
  const m = mat();
  m[12] = x;
  m[13] = y;
  m[14] = z;
  return m;
}
function scale(s: number): Mat4 {
  const m = mat();
  m[0] = m[5] = m[10] = s;
  return m;
}
function rotX(a: number): Mat4 {
  const m = mat();
  const c = Math.cos(a), s = Math.sin(a);
  m[5] = c;
  m[6] = s;
  m[9] = -s;
  m[10] = c;
  return m;
}
function rotY(a: number): Mat4 {
  const m = mat();
  const c = Math.cos(a), s = Math.sin(a);
  m[0] = c;
  m[2] = -s;
  m[8] = s;
  m[10] = c;
  return m;
}
function rotZ(a: number): Mat4 {
  const m = mat();
  const c = Math.cos(a), s = Math.sin(a);
  m[0] = c;
  m[1] = s;
  m[4] = -s;
  m[5] = c;
  return m;
}
function perspective(fovy: number, aspect: number, near: number, far: number): Mat4 {
  const f = 1 / Math.tan(fovy / 2);
  const m = new Float32Array(16);
  m[0] = f / aspect;
  m[5] = f;
  m[10] = (far + near) / (near - far);
  m[11] = -1;
  m[14] = (2 * far * near) / (near - far);
  return m;
}
function apply(m: Mat4, p: Vec3): Vec3 {
  return [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
}

/* ---------- meshes: interleaved [x y z | nx ny nz | u v] ---------- */
interface MeshData {
  v: Float32Array;
  i: Uint16Array;
}

/** UV sphere, outward faces counter-clockwise (so face culling can split inside from outside). */
function sphereMesh(lat: number, lon: number): MeshData {
  const v: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= lat; i++) {
    const th = (i / lat) * Math.PI;
    const st = Math.sin(th), ct = Math.cos(th);
    for (let j = 0; j <= lon; j++) {
      const ph = (j / lon) * Math.PI * 2;
      const x = st * Math.cos(ph), y = ct, z = st * Math.sin(ph);
      v.push(x, y, z, x, y, z, j / lon, i / lat);
    }
  }
  for (let i = 0; i < lat; i++)
    for (let j = 0; j < lon; j++) {
      const a = i * (lon + 1) + j;
      const b = a + lon + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  return { v: new Float32Array(v), i: new Uint16Array(idx) };
}

/**
 * The stream: a closed glass ribbon orbiting the sphere. Its centre line undulates gently, its
 * width breathes and it makes one full twist per loop, so it reads as a sculptural, flowing band.
 * Every point stays clear of the sphere (radius 1), which keeps the transparency ordering exact.
 */
function ribbonMesh(seg: number, radius: number, halfWidth: number): MeshData {
  const centre = (t: number): Vec3 => {
    const r = radius * (1 + 0.06 * Math.sin(2 * t + 0.7));
    return [r * Math.cos(t), 0.2 * Math.sin(2 * t) + 0.07 * Math.sin(3 * t + 1), r * Math.sin(t)];
  };
  const up: Vec3 = [0, 1, 0];
  const v: number[] = [];
  const idx: number[] = [];
  for (let k = 0; k <= seg; k++) {
    const t = (k / seg) * Math.PI * 2;
    const c = centre(t);
    const tan = norm(sub(centre(t + 1e-3), c));
    const b = norm(sub(up, mulS(tan, dot(up, tan))));
    const n0 = cross(tan, b);
    const twist = t + 0.55 * Math.sin(t + 0.4);
    const w = add(mulS(b, Math.cos(twist)), mulS(n0, Math.sin(twist)));
    const h = halfWidth * (0.6 + 0.4 * Math.sin(2 * t - 0.6));
    const n = norm(cross(tan, w));
    for (const s of [-1, 1]) {
      const p = add(c, mulS(w, h * s));
      v.push(p[0], p[1], p[2], n[0], n[1], n[2], k / seg, s);
    }
  }
  for (let k = 0; k < seg; k++) {
    const a = k * 2;
    idx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  return { v: new Float32Array(v), i: new Uint16Array(idx) };
}

/** A thin torus in the XZ plane: an orbit ring. */
function torusMesh(radius: number, tube: number, segU: number, segV: number): MeshData {
  const v: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= segU; i++) {
    const u = (i / segU) * Math.PI * 2;
    const cu = Math.cos(u), su = Math.sin(u);
    for (let j = 0; j <= segV; j++) {
      const w = (j / segV) * Math.PI * 2;
      const n: Vec3 = [Math.cos(w) * cu, Math.sin(w), Math.cos(w) * su];
      v.push(radius * cu + tube * n[0], tube * n[1], radius * su + tube * n[2], n[0], n[1], n[2], i / segU, j / segV);
    }
  }
  for (let i = 0; i < segU; i++)
    for (let j = 0; j < segV; j++) {
      const a = i * (segV + 1) + j;
      const b = a + segV + 1;
      idx.push(a, b, a + 1, b, b + 1, a + 1);
    }
  return { v: new Float32Array(v), i: new Uint16Array(idx) };
}

/* ---------- shaders ---------- */
const VERT = `
attribute vec3 aPos;
attribute vec3 aNor;
attribute vec2 aUv;
uniform mat4 uModel;
uniform mat4 uView;
uniform mat4 uProj;
varying vec3 vPos;
varying vec3 vNor;
varying vec3 vObj;
varying vec2 vUv;
varying float vViewZ;
void main() {
  vec4 w = uModel * vec4(aPos, 1.0);
  vPos = w.xyz;
  vNor = (uModel * vec4(aNor, 0.0)).xyz;
  vObj = aPos;
  vUv = aUv;
  vec4 v = uView * w;
  vViewZ = v.z;
  gl_Position = uProj * v;
}`;

const FRAG = `
precision highp float;
varying vec3 vPos;
varying vec3 vNor;
varying vec3 vObj;
varying vec2 vUv;
varying float vViewZ;
uniform vec3 uCam;
uniform float uTime;
uniform float uMode;     // 0 iridescent glass · 1 soft gold · 2 satin
uniform float uSplit;    // -1 keep behind the centre plane · 1 keep in front · 0 keep all
uniform float uCenterZ;
uniform vec3 uTint;
uniform float uBody;     // how milky the glass is face-on
uniform float uEdge;     // 1 = draw the bright glass edges of the ribbon
uniform float uFilm;     // film thickness in nm …
uniform float uFilmVar;  // … and how much it swirls
uniform float uSat;      // how saturated the film colours are (0 = pearl white, 1 = full rainbow)

// Warm studio: cream walls, an overhead softbox, a key light, and brand-coloured bounce cards.
vec3 env(vec3 d) {
  vec3 c = mix(vec3(0.80, 0.72, 0.60), vec3(0.965, 0.948, 0.912), smoothstep(-0.55, 0.35, d.y));
  c = mix(c, vec3(1.0), smoothstep(0.45, 0.95, d.y) * 0.85);
  c += vec3(1.0, 0.98, 0.94) * pow(max(dot(d, normalize(vec3(-0.6, 0.45, 0.66))), 0.0), 18.0) * 1.1;
  c = mix(c, vec3(0.85, 0.72, 0.47), smoothstep(0.35, 1.0, dot(d, normalize(vec3(0.4, -0.7, 0.4)))) * 0.62);
  c = mix(c, vec3(0.47, 0.59, 0.83), smoothstep(0.4, 1.0, dot(d, normalize(vec3(-1.0, -0.15, 0.1)))) * 0.5);
  c = mix(c, vec3(0.91, 0.55, 0.51), smoothstep(0.45, 1.0, dot(d, normalize(vec3(1.0, 0.2, -0.25)))) * 0.48);
  return c;
}

float swirl(vec3 p, float t) {
  float a = sin(p.x * 2.3 + t * 0.35 + sin(p.y * 3.1 - t * 0.2) * 1.4);
  float b = sin(p.y * 2.9 - t * 0.27 + sin(p.z * 2.2 + t * 0.31) * 1.2);
  float c = sin(p.z * 2.6 + t * 0.22 + sin(p.x * 2.7) * 1.1);
  return (a + b + c) / 3.0;
}

// Thin-film interference: reflected intensity per channel for a film d nm thick.
vec3 film(float cosI, float d) {
  float n = 1.33;
  float s2 = (1.0 - cosI * cosI) / (n * n);
  float cosT = sqrt(max(1.0 - s2, 0.0));
  vec3 ph = 6.2831853 * (2.0 * n * d * cosT) / vec3(650.0, 532.0, 450.0);
  return 0.5 - 0.5 * cos(ph);
}

void main() {
  if (uSplit != 0.0 && uSplit * (vViewZ - uCenterZ) < 0.0) discard;
  vec3 N = normalize(vNor);
  vec3 V = normalize(uCam - vPos);
  float ndv = dot(N, V);
  if (ndv < 0.0) { N = -N; ndv = -ndv; }
  vec3 R = reflect(-V, N);
  vec3 L1 = normalize(vec3(-0.45, 0.75, 0.55));
  vec3 L2 = normalize(vec3(0.72, 0.28, 0.6));
  vec4 o;
  if (uMode < 0.5) {
    float fres = pow(1.0 - ndv, 2.0);
    float d = uFilm + uFilmVar * swirl(vObj * 1.35, uTime);
    vec3 f = film(ndv, d);
    f = mix(vec3(dot(f, vec3(0.3333))), f, uSat); // mother-of-pearl, not a rainbow
    vec3 e = env(R);
    vec3 irid = e * (0.58 + 0.66 * f);
    irid *= mix(1.0, 0.82, smoothstep(0.8, 1.0, 1.0 - ndv)); // a slightly deeper contour
    float edge = smoothstep(0.7, 1.0, abs(vUv.y)) * uEdge;
    float spec = pow(max(dot(R, L1), 0.0), 240.0) * 2.4 + pow(max(dot(R, L2), 0.0), 70.0) * 0.4;
    float a = clamp(uBody + fres * 0.74 + edge * 0.45, 0.0, 1.0);
    vec3 col = mix(vec3(1.0, 0.995, 0.985), irid, clamp(fres * 1.35 + 0.25 + edge * 0.8, 0.0, 1.0));
    o = vec4(col * a + spec, min(a + spec * 0.6, 1.0));
  } else if (uMode < 1.5) {
    vec3 e = env(R);
    float l = dot(e, vec3(0.299, 0.587, 0.114));
    vec3 col = uTint * (0.42 + 0.78 * l);
    col += pow(max(dot(R, L1), 0.0), 48.0) * vec3(1.0, 0.96, 0.86) * 0.85;
    col *= mix(0.7, 1.0, ndv);
    o = vec4(col, 1.0);
  } else {
    float diff = 0.68 + 0.32 * max(dot(N, L1), 0.0);
    float rim = pow(1.0 - ndv, 3.0);
    vec3 col = uTint * diff + rim * 0.22 * env(R) + pow(max(dot(R, L1), 0.0), 36.0) * 0.28;
    o = vec4(col, 1.0);
  }
  gl_FragColor = o;
}`;

interface GpuMesh {
  vbo: WebGLBuffer;
  ibo: WebGLBuffer;
  count: number;
}

const GOLD: Vec3 = [0.851, 0.725, 0.471]; // #D9B978
const CORAL: Vec3 = [0.906, 0.545, 0.514]; // #E78B83
const INK: Vec3 = [0.23, 0.24, 0.27];

/** Returns null when WebGL is unavailable; callers keep their static fallback. */
export function createOrbRenderer(canvas: HTMLCanvasElement, variant: OrbVariant = "hero"): OrbRenderer | null {
  const gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: true, depth: true, powerPreference: "low-power" }) as WebGLRenderingContext | null;
  if (!gl) return null;

  const compile = (type: number, src: string) => {
    const s = gl.createShader(type)!;
    gl.shaderSource(s, src);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
      console.warn("Orb shader:", gl.getShaderInfoLog(s));
      return null;
    }
    return s;
  };
  const vs = compile(gl.VERTEX_SHADER, VERT);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG);
  if (!vs || !fs) return null;
  const prog = gl.createProgram()!;
  gl.attachShader(prog, vs);
  gl.attachShader(prog, fs);
  gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
    console.warn("Orb program:", gl.getProgramInfoLog(prog));
    return null;
  }
  gl.useProgram(prog);

  const loc = {
    aPos: gl.getAttribLocation(prog, "aPos"),
    aNor: gl.getAttribLocation(prog, "aNor"),
    aUv: gl.getAttribLocation(prog, "aUv"),
  };
  const u = (name: string) => gl.getUniformLocation(prog, name);
  const U = {
    model: u("uModel"),
    view: u("uView"),
    proj: u("uProj"),
    cam: u("uCam"),
    time: u("uTime"),
    mode: u("uMode"),
    split: u("uSplit"),
    centerZ: u("uCenterZ"),
    tint: u("uTint"),
    body: u("uBody"),
    edge: u("uEdge"),
    film: u("uFilm"),
    filmVar: u("uFilmVar"),
    sat: u("uSat"),
  };

  const upload = (m: MeshData): GpuMesh => {
    const vbo = gl.createBuffer()!;
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, m.v, gl.STATIC_DRAW);
    const ibo = gl.createBuffer()!;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ibo);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.i, gl.STATIC_DRAW);
    return { vbo, ibo, count: m.i.length };
  };
  const sphere = upload(sphereMesh(48, 72));
  const ribbon = upload(ribbonMesh(560, 1.6, 0.36));
  const ring = upload(torusMesh(1.98, 0.017, 260, 10));
  const ringInk = upload(torusMesh(2.04, 0.0055, 260, 8));
  const satellite = upload(sphereMesh(18, 28));

  gl.enableVertexAttribArray(loc.aPos);
  gl.enableVertexAttribArray(loc.aNor);
  if (loc.aUv >= 0) gl.enableVertexAttribArray(loc.aUv);

  const bind = (m: GpuMesh) => {
    gl.bindBuffer(gl.ARRAY_BUFFER, m.vbo);
    gl.vertexAttribPointer(loc.aPos, 3, gl.FLOAT, false, 32, 0);
    gl.vertexAttribPointer(loc.aNor, 3, gl.FLOAT, false, 32, 12);
    if (loc.aUv >= 0) gl.vertexAttribPointer(loc.aUv, 2, gl.FLOAT, false, 32, 24);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, m.ibo);
  };

  let camDist = 7.2;
  let proj = perspective((34 * Math.PI) / 180, 1, 0.1, 50);
  const finale = variant === "finale";

  const draw = (m: GpuMesh, model: Mat4, mode: number, split: number, opts: { tint?: Vec3; body?: number; edge?: number; film?: number; filmVar?: number; sat?: number } = {}) => {
    bind(m);
    gl.uniformMatrix4fv(U.model, false, model);
    gl.uniform1f(U.mode, mode);
    gl.uniform1f(U.split, split);
    const t = opts.tint ?? GOLD;
    gl.uniform3f(U.tint, t[0], t[1], t[2]);
    gl.uniform1f(U.body, opts.body ?? 0.05);
    gl.uniform1f(U.edge, opts.edge ?? 0);
    gl.uniform1f(U.film, opts.film ?? 420);
    gl.uniform1f(U.filmVar, opts.filmVar ?? 160);
    gl.uniform1f(U.sat, opts.sat ?? 0.6);
    gl.drawElements(gl.TRIANGLES, m.count, gl.UNSIGNED_SHORT, 0);
  };

  return {
    resize(w, h, dpr) {
      const pw = Math.max(1, Math.round(w * dpr));
      const ph = Math.max(1, Math.round(h * dpr));
      if (canvas.width !== pw || canvas.height !== ph) {
        canvas.width = pw;
        canvas.height = ph;
      }
      gl.viewport(0, 0, pw, ph);
      const aspect = w / Math.max(h, 1);
      const fov = (34 * Math.PI) / 180;
      const half = Math.tan(fov / 2);
      // Keep the whole orbit (≈2.25 units from the centre) inside the frame at any aspect ratio.
      camDist = Math.max(7.2, 2.3 / (half * Math.min(aspect, 1)));
      proj = perspective(fov, aspect, 0.1, 50);
    },

    render(f) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

      const view = translate(0, 0, -camDist);
      gl.uniformMatrix4fv(U.view, false, view);
      gl.uniformMatrix4fv(U.proj, false, proj);
      gl.uniform3f(U.cam, 0, 0, camDist);
      gl.uniform1f(U.time, f.time);
      gl.uniform1f(U.centerZ, -camDist);

      const scene = chain(translate(0, f.lift, 0), rotX(f.tiltX), rotY(f.tiltY));
      const sphereM = chain(scene, rotY(f.time * 0.1 + f.spin * 0.7), rotX(0.3));
      const ribbonM = chain(scene, rotZ(finale ? 0.18 : 0.4), rotX(finale ? -0.5 : -0.3), rotY(-(f.time * 0.16 + f.spin)));
      const ringM = chain(scene, rotZ(finale ? -0.3 : -0.5), rotX(finale ? 0.32 : 0.2), rotY(f.time * 0.04 + f.spin * 0.25));
      const ringInkM = chain(scene, rotZ(0.85), rotX(0.42), rotY(-f.time * 0.03));
      const a = f.time * 0.32 + f.spin * 1.3;
      const satPos = apply(ringM, [1.98 * Math.cos(a), 0, 1.98 * Math.sin(a)]);
      const satM = chain(translate(satPos[0], satPos[1], satPos[2]), scale(0.088));

      for (const split of [-1, 1]) {
        // Opaque pieces write depth so the glass behind them is hidden correctly.
        gl.depthMask(true);
        gl.disable(gl.CULL_FACE);
        draw(ring, ringM, 1, split, { tint: GOLD });
        draw(ringInk, ringInkM, 2, split, { tint: INK });
        draw(satellite, satM, 2, split, { tint: CORAL });
        // The ribbon blends without writing depth, so its folds never cut holes in each other.
        gl.depthMask(false);
        draw(ribbon, ribbonM, 0, split, { body: 0.18, edge: 1, film: 380, filmVar: 190, sat: 0.55 });
        if (split === -1) {
          gl.enable(gl.CULL_FACE);
          gl.cullFace(gl.FRONT);
          draw(sphere, sphereM, 0, 0, { body: 0.03, film: 430, filmVar: 170, sat: 0.72 });
          gl.cullFace(gl.BACK);
          draw(sphere, sphereM, 0, 0, { body: 0.055, film: 430, filmVar: 170, sat: 0.72 });
          gl.disable(gl.CULL_FACE);
        }
      }
      gl.depthMask(true);
    },

    dispose() {
      for (const m of [sphere, ribbon, ring, ringInk, satellite]) {
        gl.deleteBuffer(m.vbo);
        gl.deleteBuffer(m.ibo);
      }
      gl.deleteProgram(prog);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
    },
  };
}
