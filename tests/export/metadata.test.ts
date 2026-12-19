import { describe, expect, it } from "vitest";
import { crc32, readJpegInfo, readPngInfo, setJpegDpi, setPngDpi } from "@/lib/export/metadata";
import { encodePng, renderSvg } from "../vector/harness";

const png = () => {
  const data = new Uint8ClampedArray(3 * 2 * 4);
  for (let i = 0; i < 6; i++) data.set([200, 40 + i * 20, 90, 255], i * 4);
  return new Uint8Array(encodePng({ width: 3, height: 2, data }));
};

describe("PNG resolution", () => {
  it("writes a pHYs chunk right after IHDR and reads it back", () => {
    const src = png();
    expect(readPngInfo(src)?.dpi).toBeNull();
    const out = setPngDpi(src, 300);
    expect(out.length).toBe(src.length + 21);
    const info = readPngInfo(out)!;
    expect(info).toMatchObject({ width: 3, height: 2, dpi: 300, colorType: 6 });
    // chunk order: IHDR (at 8) then pHYs (at 33)
    expect(String.fromCharCode(...out.subarray(37, 41))).toBe("pHYs");
    // the chunk's CRC is valid
    const crc = ((out[50] << 24) | (out[51] << 16) | (out[52] << 8) | out[53]) >>> 0;
    expect(crc).toBe(crc32(out, 37, 50));
  });

  it("replaces an existing pHYs instead of adding a second", () => {
    const once = setPngDpi(png(), 72);
    const twice = setPngDpi(once, 600);
    expect(twice.length).toBe(once.length);
    expect(readPngInfo(twice)?.dpi).toBe(600);
  });

  it("still decodes as a picture afterwards", () => {
    const out = setPngDpi(png(), 300);
    const b64 = Buffer.from(out).toString("base64");
    const img = renderSvg(`<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="3" height="2" viewBox="0 0 3 2"><image width="3" height="2" href="data:image/png;base64,${b64}" image-rendering="pixelated"/></svg>`, 3);
    expect(Array.from(img.data.subarray(0, 4))).toEqual([200, 40, 90, 255]);
  });

  it("rejects things that are not PNGs", () => {
    expect(() => setPngDpi(new Uint8Array(64), 300)).toThrow();
    expect(readPngInfo(new Uint8Array(64))).toBeNull();
  });
});

describe("JPEG resolution", () => {
  const sof = [0xff, 0xc0, 0x00, 0x11, 0x08, 0x00, 0x20, 0x00, 0x30, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  const withJfif = () => Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00, ...sof, 0xff, 0xd9]);
  const bare = () => Uint8Array.from([0xff, 0xd8, ...sof, 0xff, 0xd9]);

  it("patches the density of an existing JFIF header", () => {
    const out = setJpegDpi(withJfif(), 300);
    expect(out.length).toBe(withJfif().length);
    expect(readJpegInfo(out)).toEqual({ width: 0x30, height: 0x20, dpi: 300 });
  });

  it("adds a JFIF header when there is none", () => {
    const src = bare();
    expect(readJpegInfo(src)?.dpi).toBeNull();
    const out = setJpegDpi(src, 150);
    expect(out.length).toBe(src.length + 18);
    expect(readJpegInfo(out)).toEqual({ width: 0x30, height: 0x20, dpi: 150 });
    expect(Array.from(out.subarray(0, 4))).toEqual([0xff, 0xd8, 0xff, 0xe0]);
  });

  it("rejects things that are not JPEGs", () => {
    expect(() => setJpegDpi(new Uint8Array(64), 300)).toThrow();
  });
});
