/**
 * Three small pictures drawn on the spot, so the studio can be tried without a file. They are made
 * here, from scratch (no third-party artwork) and each shows a different strength of the engine.
 */
export interface Sample {
  id: "badge" | "sketch" | "sticker";
  title: string;
  hint: string;
  make: () => Promise<File>;
}

function canvas(w: number, h: number) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return { c, g: c.getContext("2d", { willReadFrequently: true })! };
}

function toFile(c: HTMLCanvasElement, name: string): Promise<File> {
  return new Promise((resolve, reject) => c.toBlob((b) => (b ? resolve(new File([b], name, { type: "image/png" })) : reject(new Error("Could not make the sample."))), "image/png"));
}

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The StreamSphere mark, shrunk to 48 px and blown back up with hard pixels. */
async function badge(): Promise<File> {
  const small = canvas(48, 48);
  const g = small.g;
  g.fillStyle = "#f5f1e8";
  g.fillRect(0, 0, 48, 48);
  g.save();
  g.translate(2, 2);
  g.scale(44 / 32, 44 / 32);
  g.fillStyle = "#17191e";
  g.beginPath();
  g.arc(16, 16, 16, 0, Math.PI * 2);
  g.fill();
  g.lineWidth = 2.3;
  g.lineCap = "round";
  g.strokeStyle = "#d9b978";
  g.stroke(new Path2D("M5.2 19.8c3.3-6 7.6-8.7 12-6.7 3.1 1.4 5.4 1 9.6-3.3"));
  g.strokeStyle = "#7896d4";
  g.stroke(new Path2D("M6.4 24.6c3.7-3.7 7.4-4.7 10.7-3.2 2.7 1.2 5.2.9 8.8-1.7"));
  g.fillStyle = "#e78b83";
  g.beginPath();
  g.arc(23.6, 8.6, 2.3, 0, Math.PI * 2);
  g.fill();
  g.restore();
  const big = canvas(480, 480);
  big.g.imageSmoothingEnabled = false;
  big.g.drawImage(small.c, 0, 0, 480, 480);
  return toFile(big.c, "pixelated-logo.png");
}

/** Wobbly ink lines on lit, slightly grainy paper. */
async function sketch(): Promise<File> {
  const W = 720;
  const H = 520;
  const { c, g } = canvas(W, H);
  const r = rng(7);
  const paper = g.createLinearGradient(0, 0, W, H);
  paper.addColorStop(0, "#f1ebdb");
  paper.addColorStop(1, "#ddd5c0");
  g.fillStyle = paper;
  g.fillRect(0, 0, W, H);
  g.lineCap = "round";
  g.lineJoin = "round";
  g.strokeStyle = "#26231f";
  const wob = (v: number, a = 2.4) => v + (r() - 0.5) * a * 2;
  const line = (pts: [number, number][], w = 3.2) => {
    for (let pass = 0; pass < 2; pass++) {
      g.lineWidth = w - pass * 0.9;
      g.beginPath();
      pts.forEach(([x, y], i) => (i ? g.lineTo(wob(x), wob(y)) : g.moveTo(wob(x), wob(y))));
      g.stroke();
    }
  };
  const circle = (cx: number, cy: number, rad: number, w = 3.2) => {
    for (let pass = 0; pass < 2; pass++) {
      g.lineWidth = w - pass * 0.9;
      g.beginPath();
      for (let a = 0; a <= 6.5; a += 0.2) {
        const rr = rad + (r() - 0.5) * 3;
        g[a === 0 ? "moveTo" : "lineTo"](cx + Math.cos(a + pass * 0.15) * rr, cy + Math.sin(a + pass * 0.15) * rr);
      }
      g.stroke();
    }
  };
  circle(560, 120, 52);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    line([[560 + Math.cos(a) * 66, 120 + Math.sin(a) * 66], [560 + Math.cos(a) * 88, 120 + Math.sin(a) * 88]], 2.6);
  }
  line([[40, 400], [150, 250], [230, 330], [330, 190], [470, 400]], 3.6);
  line([[330, 190], [360, 240], [345, 262], [380, 300]], 2.2);
  line([[420, 400], [520, 300], [600, 360], [690, 280]], 3.6);
  line([[20, 440], [700, 440]], 3);
  line([[130, 440], [130, 372]], 3.4);
  circle(130, 340, 34);
  line([[96, 340], [164, 340]], 2);
  const img = g.getImageData(0, 0, W, H);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (r() - 0.5) * 14;
    img.data[i] += n;
    img.data[i + 1] += n;
    img.data[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
  return toFile(c, "rough-sketch.png");
}

/** A die-cut sun on a transparent background. */
async function sticker(): Promise<File> {
  const S = 640;
  const { c, g } = canvas(S, S);
  g.lineJoin = "round";
  const body = new Path2D();
  body.arc(320, 330, 150, 0, Math.PI * 2);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    const p = new Path2D();
    p.moveTo(320 + Math.cos(a - 0.14) * 170, 330 + Math.sin(a - 0.14) * 170);
    p.lineTo(320 + Math.cos(a) * 250, 330 + Math.sin(a) * 250);
    p.lineTo(320 + Math.cos(a + 0.14) * 170, 330 + Math.sin(a + 0.14) * 170);
    p.closePath();
    body.addPath(p);
  }
  g.fillStyle = "#ffffff";
  g.strokeStyle = "#ffffff";
  g.lineWidth = 44;
  g.stroke(body);
  g.fill(body);
  g.fillStyle = "#7896d4";
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 - Math.PI / 2;
    g.beginPath();
    g.moveTo(320 + Math.cos(a - 0.14) * 170, 330 + Math.sin(a - 0.14) * 170);
    g.lineTo(320 + Math.cos(a) * 250, 330 + Math.sin(a) * 250);
    g.lineTo(320 + Math.cos(a + 0.14) * 170, 330 + Math.sin(a + 0.14) * 170);
    g.closePath();
    g.fill();
  }
  g.fillStyle = "#d9b978";
  g.beginPath();
  g.arc(320, 330, 150, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#e78b83";
  for (const x of [250, 390]) {
    g.beginPath();
    g.arc(x, 372, 22, 0, Math.PI * 2);
    g.fill();
  }
  g.fillStyle = "#17191e";
  for (const x of [270, 370]) {
    g.beginPath();
    g.ellipse(x, 312, 11, 17, 0, 0, Math.PI * 2);
    g.fill();
  }
  g.strokeStyle = "#17191e";
  g.lineWidth = 9;
  g.lineCap = "round";
  g.beginPath();
  g.arc(320, 345, 46, 0.25 * Math.PI, 0.75 * Math.PI);
  g.stroke();
  return toFile(c, "sun-sticker.png");
}

export const SAMPLES: Sample[] = [
  { id: "badge", title: "Pixelated logo", hint: "48 px, blown up", make: badge },
  { id: "sketch", title: "Rough sketch", hint: "Ink on grainy paper", make: sketch },
  { id: "sticker", title: "Sticker", hint: "Transparent PNG", make: sticker },
];
