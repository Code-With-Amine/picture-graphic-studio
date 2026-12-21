import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { crc32 } from "@/lib/export/metadata";
import { analyzeAlpha, cropRaster } from "@/lib/print/alpha";
import { MAX_PRINT_PIXELS, sniffImageFile } from "@/lib/print/file";
import { encodePng } from "@/lib/print/png";
import { jpegEmbedProblem, readJpegFacts } from "@/lib/print/image";
import type { Raster } from "@/lib/print/types";
import { characterArt, circleArt, opaquePhoto, ringArt } from "./fixtures";

const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const chunk = (type: string, data: number[] | Uint8Array) => {
  const body = new Uint8Array([...type].map((c) => c.charCodeAt(0)).concat([...data]));
  return new Uint8Array([...u32(data.length), ...body, ...u32(crc32(body))]);
};
const cat = (...a: Uint8Array[]) => {
  const out = new Uint8Array(a.reduce((s, x) => s + x.length, 0));
  let o = 0;
  for (const x of a) {
    out.set(x, o);
    o += x.length;
  }
  return out;
};
const SIG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

/** An RGB (colour type 2) or palette (3) PNG of one flat colour, optionally with a tRNS chunk. */
function simplePng(w: number, h: number, colorType: 2 | 3 | 6, opts: { trns?: number[]; extra?: Uint8Array[] } = {}): Uint8Array {
  const bpp = colorType === 2 ? 3 : colorType === 6 ? 4 : 1;
  const raw = new Uint8Array((w * bpp + 1) * h);
  const ihdr = chunk("IHDR", [...u32(w), ...u32(h), 8, colorType, 0, 0, 0]);
  return cat(
    SIG,
    ihdr,
    ...(colorType === 3 ? [chunk("PLTE", [255, 0, 0, 0, 255, 0])] : []),
    ...(opts.trns ? [chunk("tRNS", opts.trns)] : []),
    ...(opts.extra ?? []),
    chunk("IDAT", deflateSync(raw)),
    chunk("IEND", []),
  );
}

function jpegBytes(w: number, h: number, opts: { orientation?: number; components?: number; icc?: boolean; eoi?: boolean } = {}): Uint8Array {
  const parts: number[] = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
  if (opts.orientation && opts.orientation !== 1) {
    // APP1 Exif, little-endian TIFF, one IFD entry: orientation
    const tiff = [0x49, 0x49, 42, 0, 8, 0, 0, 0, 1, 0, 0x12, 0x01, 3, 0, 1, 0, 0, 0, opts.orientation, 0, 0, 0, 0, 0, 0, 0];
    const body = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
    parts.push(0xff, 0xe1, ((body.length + 2) >> 8) & 255, (body.length + 2) & 255, ...body);
  }
  if (opts.icc) {
    const body = [0x49, 0x43, 0x43, 0x5f, 0x50, 0x52, 0x4f, 0x46, 0x49, 0x4c, 0x45, 0, 1, 1, 0, 0, 0, 0];
    parts.push(0xff, 0xe2, ((body.length + 2) >> 8) & 255, (body.length + 2) & 255, ...body);
  }
  const comps = opts.components ?? 3;
  const sof = [8, h >> 8, h & 255, w >> 8, w & 255, comps, ...Array.from({ length: comps }, (_, i) => [i + 1, 0x11, 0]).flat()];
  parts.push(0xff, 0xc0, ((sof.length + 2) >> 8) & 255, (sof.length + 2) & 255, ...sof);
  parts.push(0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 1, 2, 3, 4);
  if (opts.eoi !== false) parts.push(0xff, 0xd9);
  return new Uint8Array(parts);
}

describe("reading the file itself", () => {
  it("identifies formats from the bytes, whatever the name says", async () => {
    const png = await encodePng(circleArt(64));
    expect(sniffImageFile(png).format).toBe("png");
    const jpg = jpegBytes(40, 30);
    const facts = sniffImageFile(jpg, "sticker.png", "image/png");
    expect(facts.format).toBe("jpeg");
    expect(facts.canCarryAlpha).toBe(false);
    expect(facts.width).toBe(40);
    expect(facts.height).toBe(30);
    expect(facts.warnings.join(" ")).toMatch(/named like a PNG but its contents are JPEG/);
  });

  it("knows whether a PNG can carry transparency (colour type, palette transparency)", async () => {
    const rgba = sniffImageFile(await encodePng(circleArt(32)));
    expect(rgba.canCarryAlpha).toBe(true);
    expect(rgba.width).toBe(32);
    const rgb = sniffImageFile(simplePng(16, 8, 2));
    expect(rgb.canCarryAlpha).toBe(false);
    expect(rgb.errors).toEqual([]);
    const palette = sniffImageFile(simplePng(16, 8, 3));
    expect(palette.canCarryAlpha).toBe(false);
    const paletteT = sniffImageFile(simplePng(16, 8, 3, { trns: [0, 255] }));
    expect(paletteT.canCarryAlpha).toBe(true);
    const colorKey = sniffImageFile(simplePng(16, 8, 2, { trns: [0, 255, 0, 255, 0, 255] }));
    expect(colorKey.canCarryAlpha).toBe(true);
  });

  it("rejects damaged and truncated files with a plain explanation", async () => {
    const png = await encodePng(circleArt(48));
    const cut = sniffImageFile(png.subarray(0, png.length - 30));
    expect(cut.errors.length).toBeGreaterThan(0);
    const flipped = png.slice();
    flipped[Math.floor(png.length / 2)] ^= 0xff;
    expect(sniffImageFile(flipped).errors.join(" ")).toMatch(/damaged|checksum|cut short/);
    expect(sniffImageFile(jpegBytes(10, 10, { eoi: false })).errors.join(" ")).toMatch(/cut short/);
    expect(sniffImageFile(new TextEncoder().encode("hello world")).errors.join(" ")).toMatch(/not a picture/);
    expect(sniffImageFile(new Uint8Array()).errors.length).toBeGreaterThan(0);
  });

  it("refuses pictures that are too large for the browser, from the header alone", () => {
    const huge = simplePng(6000, 6000, 2);
    const f = sniffImageFile(huge);
    expect(6000 * 6000).toBeGreaterThan(MAX_PRINT_PIXELS);
    expect(f.errors.join(" ")).toMatch(/36 megapixels/);
    expect(sniffImageFile(simplePng(4000, 4000, 2)).errors).toEqual([]);
  });

  it("explains that SVG is not accepted as artwork", () => {
    const f = sniffImageFile(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>'), "logo.svg");
    expect(f.format).toBe("svg");
    expect(f.errors.join(" ")).toMatch(/PNG/);
  });

  it("reads WebP dimensions and its alpha flag", () => {
    const riff = (chunkId: string, payload: number[]) => {
      const body = [...[..."WEBP"].map((c) => c.charCodeAt(0)), ...[...chunkId].map((c) => c.charCodeAt(0)), payload.length & 255, (payload.length >> 8) & 255, 0, 0, ...payload];
      return new Uint8Array([...[..."RIFF"].map((c) => c.charCodeAt(0)), body.length & 255, (body.length >> 8) & 255, 0, 0, ...body]);
    };
    // VP8X: flags (alpha 0x10), 3 reserved, canvas (w-1, h-1) 24-bit LE
    const x = (flags: number, w: number, h: number) => riff("VP8X", [flags, 0, 0, 0, (w - 1) & 255, ((w - 1) >> 8) & 255, 0, (h - 1) & 255, ((h - 1) >> 8) & 255, 0]);
    const a = sniffImageFile(x(0x10, 300, 200));
    expect(a).toMatchObject({ format: "webp", width: 300, height: 200, canCarryAlpha: true });
    const b = sniffImageFile(x(0, 300, 200));
    expect(b.canCarryAlpha).toBe(false);
    const anim = sniffImageFile(x(0x02, 10, 10));
    expect(anim.animated).toBe(true);
    expect(anim.warnings.join(" ")).toMatch(/animated/);
  });

  it("reads JPEG facts that decide whether the original bytes can go straight into a PDF", () => {
    expect(readJpegFacts(jpegBytes(640, 480))).toMatchObject({ width: 640, height: 480, components: 3, orientation: 1, hasIccProfile: false });
    expect(jpegEmbedProblem(readJpegFacts(jpegBytes(640, 480)))).toBeNull();
    expect(jpegEmbedProblem(readJpegFacts(jpegBytes(640, 480, { orientation: 6 })))).toMatch(/rotated/);
    expect(jpegEmbedProblem(readJpegFacts(jpegBytes(640, 480, { components: 4 })))).toMatch(/CMYK/);
    expect(jpegEmbedProblem(readJpegFacts(jpegBytes(640, 480, { icc: true })))).toMatch(/colour profile/);
    expect(readJpegFacts(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});

describe("does the picture really have transparency?", () => {
  const opaque = (w = 200, h = 120): Raster => {
    const p = opaquePhoto(w, h);
    return { width: p.width, height: p.height, data: p.data };
  };

  it("calls a PNG with an alpha channel but no transparent pixel opaque", () => {
    const a = analyzeAlpha(opaque());
    expect(a.verdict).toBe("opaque");
    expect(a.transparentFraction).toBe(0);
    expect(a.subjectFraction).toBe(1);
    expect(a.reasons.join(" ")).toMatch(/No pixel is transparent/);
  });

  it("recognises a cut-out: transparent background around a subject, with its bounding box", () => {
    const a = analyzeAlpha(circleArt(400));
    expect(a.verdict).toBe("cutout");
    expect(a.outsideFraction).toBeGreaterThan(0.2);
    expect(a.borderTransparentFraction).toBeGreaterThan(0.6);
    expect(a.subjectBox).toBeTruthy();
    // the disc has radius 0.4 of the picture: its box is about 0.8 × 0.8
    expect(a.subjectBox!.w / 400).toBeCloseTo(0.8, 1);
    expect(a.subjectBox!.h / 400).toBeCloseTo(0.8, 1);
    expect(a.touches).toEqual({ left: false, top: false, right: false, bottom: false });
    expect(analyzeAlpha(characterArt(500)).verdict).toBe("cutout");
  });

  it("treats a picture whose only transparency is a hole in the middle as ambiguous", () => {
    const img = opaque(300, 300);
    for (let y = 100; y < 200; y++) for (let x = 100; x < 200; x++) img.data[(y * 300 + x) * 4 + 3] = 0;
    const a = analyzeAlpha(img);
    expect(a.verdict).toBe("ambiguous");
    expect(a.outsideFraction).toBe(0);
    expect(a.reasons.join(" ")).toMatch(/enclosed inside the artwork/);
  });

  it("flags a soft translucent band as a probable baked-in shadow", () => {
    const img = { ...circleArt(400) };
    const data = new Uint8ClampedArray(img.data);
    // grow a 12 px, 35 % alpha grey halo around the disc
    const cx = 200;
    const cy = 200;
    for (let y = 0; y < 400; y++) for (let x = 0; x < 400; x++) {
      const d = Math.hypot(x - cx, y - cy);
      const i = (y * 400 + x) * 4;
      if (d > 160 && d < 176) {
        data[i] = data[i + 1] = data[i + 2] = 40;
        data[i + 3] = 90;
      }
    }
    const a = analyzeAlpha({ width: 400, height: 400, data });
    expect(a.shadowSuspected).toBe(true);
    expect(a.reasons.join(" ")).toMatch(/drop shadow/);
    expect(analyzeAlpha(circleArt(400)).shadowSuspected).toBe(false);
  });

  it("detects artwork that touches the picture edge, an empty picture, and a tiny subject", () => {
    const cut = opaque(100, 100);
    for (let y = 0; y < 100; y++) for (let x = 60; x < 100; x++) cut.data[(y * 100 + x) * 4 + 3] = 0;
    const a = analyzeAlpha(cut);
    expect(a.verdict).toBe("cutout");
    expect(a.touches.left && a.touches.top && a.touches.bottom).toBe(true);
    expect(a.touches.right).toBe(false);
    expect(a.reasons.join(" ")).toMatch(/touches the/);
    const empty = analyzeAlpha({ width: 10, height: 10, data: new Uint8ClampedArray(400) });
    expect(empty.verdict).toBe("empty");
    const tiny = opaque(200, 200);
    for (let i = 0; i < 200 * 200; i++) tiny.data[i * 4 + 3] = 0;
    for (let y = 90; y < 100; y++) for (let x = 90; x < 100; x++) tiny.data[(y * 200 + x) * 4 + 3] = 255;
    expect(analyzeAlpha(tiny).reasons.join(" ")).toMatch(/small part of the picture/);
  });

  it("calls a ring on a transparent square a cut-out whose hole is not 'outside'", () => {
    const a = analyzeAlpha(ringArt(400));
    expect(a.verdict).toBe("cutout");
    expect(a.transparentFraction).toBeGreaterThan(a.outsideFraction);
  });

  it("crops to the subject's box", () => {
    const art = circleArt(400);
    const a = analyzeAlpha(art);
    const c = cropRaster(art, a.subjectBox!);
    expect(c.width).toBe(a.subjectBox!.w);
    const again = analyzeAlpha(c);
    expect(again.touches.left && again.touches.right && again.touches.top && again.touches.bottom).toBe(true);
    expect(again.subjectBox).toMatchObject({ x: 0, y: 0 });
  });
});
