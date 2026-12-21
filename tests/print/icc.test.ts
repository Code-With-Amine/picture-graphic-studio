import { describe, expect, it } from "vitest";
import { assembleIccProfile, isSrgbProfile } from "@/lib/print/icc";
import { jpegEmbedProblem, readJpegFacts } from "@/lib/print/image";
import { sniffImageFile } from "@/lib/print/file";

type Colorants = Record<"rXYZ" | "gXYZ" | "bXYZ", [number, number, number]>;
const SRGB: Colorants = { rXYZ: [0.436, 0.2225, 0.0139], gXYZ: [0.3851, 0.7169, 0.0971], bXYZ: [0.1431, 0.0606, 0.7141] };
const DISPLAY_P3: Colorants = { rXYZ: [0.5151, 0.2412, -0.0011], gXYZ: [0.292, 0.6922, 0.0419], bXYZ: [0.1571, 0.0666, 0.7841] };
const ADOBE_RGB: Colorants = { rXYZ: [0.6097, 0.3111, 0.0195], gXYZ: [0.2053, 0.6257, 0.0609], bXYZ: [0.1492, 0.0632, 0.7446] };

const be32 = (v: number) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];
const s15 = (v: number) => be32(Math.round(v * 65536) | 0);
const tag = (s: string) => [...s].map((c) => c.charCodeAt(0));
const pad4 = (a: number[]) => [...a, ...Array((4 - (a.length % 4)) % 4).fill(0)];

type Curve = { gamma: number } | "para" | "table";
const srgbDecode = (x: number) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
function curveBlock(c: Curve): number[] {
  if (c === "para") return [...tag("para"), 0, 0, 0, 0, 0, 3, 0, 0, ...s15(2.4), ...s15(1 / 1.055), ...s15(0.055 / 1.055), ...s15(1 / 12.92), ...s15(0.04045)];
  if (c === "table") {
    const n = 1024;
    const table = Array.from({ length: n }, (_, i) => Math.round(srgbDecode(i / (n - 1)) * 65535));
    return pad4([...tag("curv"), 0, 0, 0, 0, ...be32(n), ...table.flatMap((v) => [v >> 8, v & 255])]);
  }
  const g = Math.round(c.gamma * 256);
  return pad4([...tag("curv"), 0, 0, 0, 0, ...be32(1), g >> 8, g & 255]);
}

/** A minimal ICC display profile (matrix/TRC kind) with the given colorants and tone curve. */
function profile(colorants: Colorants, curve: Curve, space = "RGB "): Uint8Array {
  const tags: Array<[string, number[]]> = [
    ...(["rXYZ", "gXYZ", "bXYZ"] as const).map((k) => [k, [...tag("XYZ "), 0, 0, 0, 0, ...colorants[k].flatMap(s15)]] as [string, number[]]),
    ...(["rTRC", "gTRC", "bTRC"] as const).map((k) => [k, curveBlock(curve)] as [string, number[]]),
  ];
  const tableEnd = 128 + 4 + tags.length * 12;
  const table: number[] = [...be32(tags.length)];
  const data: number[] = [];
  for (const [name, block] of tags) {
    table.push(...tag(name), ...be32(tableEnd + data.length), ...be32(block.length));
    data.push(...block);
  }
  const header = Array(128).fill(0);
  header.splice(8, 4, 2, 0x10, 0, 0);
  header.splice(12, 4, ...tag("mntr"));
  header.splice(16, 4, ...tag(space));
  header.splice(20, 4, ...tag("XYZ "));
  header.splice(36, 4, ...tag("acsp"));
  const all = [...header, ...table, ...data];
  all.splice(0, 4, ...be32(all.length));
  return new Uint8Array(all);
}

/** A tiny JPEG that carries the profile in one or more APP2 pieces. */
function jpegWith(profileBytes: Uint8Array | null, pieces = 1, drop?: number): Uint8Array {
  const parts: number[] = [0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0];
  if (profileBytes) {
    const size = Math.ceil(profileBytes.length / pieces);
    for (let i = 0; i < pieces; i++) {
      if (i === drop) continue;
      const body = [...tag("ICC_PROFILE"), 0, i + 1, pieces, ...profileBytes.subarray(i * size, (i + 1) * size)];
      parts.push(0xff, 0xe2, ((body.length + 2) >> 8) & 255, (body.length + 2) & 255, ...body);
    }
  }
  const sof = [8, 0, 30, 0, 40, 3, 1, 0x11, 0, 2, 0x11, 0, 3, 0x11, 0];
  parts.push(0xff, 0xc0, 0, sof.length + 2, ...sof, 0xff, 0xda, 0, 8, 1, 1, 0, 0, 63, 0, 1, 2, 3, 4, 0xff, 0xd9);
  return new Uint8Array(parts);
}

describe("recognising an sRGB profile", () => {
  it("accepts sRGB colorants with the parametric sRGB curve, a 1024-point table, or a plain 2.2 gamma", () => {
    expect(isSrgbProfile(profile(SRGB, "para"))).toBe(true);
    expect(isSrgbProfile(profile(SRGB, "table"))).toBe(true);
    expect(isSrgbProfile(profile(SRGB, { gamma: 2.2 }))).toBe(true);
  });

  it("rejects wide-gamut colorants even with sRGB's tone curve", () => {
    expect(isSrgbProfile(profile(DISPLAY_P3, "para"))).toBe(false);
    expect(isSrgbProfile(profile(ADOBE_RGB, { gamma: 2.2 }))).toBe(false);
  });

  it("rejects sRGB colorants with a very different tone curve", () => {
    expect(isSrgbProfile(profile(SRGB, { gamma: 1.8 }))).toBe(false);
    expect(isSrgbProfile(profile(SRGB, { gamma: 2.4 }))).toBe(false);
  });

  it("rejects anything it cannot read, instead of guessing", () => {
    expect(isSrgbProfile(null)).toBe(false);
    expect(isSrgbProfile(new Uint8Array(10))).toBe(false);
    expect(isSrgbProfile(profile(SRGB, "para", "GRAY"))).toBe(false);
    expect(isSrgbProfile(profile(SRGB, "para").subarray(0, 180))).toBe(false);
    const noSignature = profile(SRGB, "para");
    noSignature[36] = 0;
    expect(isSrgbProfile(noSignature)).toBe(false);
  });

  it("joins a profile that was split over several markers, and refuses an incomplete set", () => {
    const p = profile(SRGB, "para");
    const half = Math.ceil(p.length / 2);
    const chunks = [
      { seq: 2, count: 2, data: p.subarray(half) },
      { seq: 1, count: 2, data: p.subarray(0, half) },
    ];
    expect(Array.from(assembleIccProfile(chunks)!)).toEqual(Array.from(p));
    expect(assembleIccProfile([chunks[0]])).toBeNull();
    expect(assembleIccProfile([])).toBeNull();
    expect(assembleIccProfile([chunks[0], chunks[0]])).toBeNull();
  });
});

describe("JPEG pictures and their colour profile", () => {
  it("lets an sRGB-tagged JPEG go into the PDF untouched, however the profile is split up", () => {
    const p = profile(SRGB, "para");
    for (const pieces of [1, 2, 3]) {
      const facts = readJpegFacts(jpegWith(p, pieces));
      expect(facts).toMatchObject({ hasIccProfile: true, iccIsSrgb: true });
      expect(jpegEmbedProblem(facts)).toBeNull();
    }
  });

  it("keeps a JPEG with no profile embeddable, and marks it as having none", () => {
    const facts = readJpegFacts(jpegWith(null));
    expect(facts).toMatchObject({ hasIccProfile: false, iccIsSrgb: false });
    expect(jpegEmbedProblem(facts)).toBeNull();
  });

  it("decodes a wide-gamut JPEG instead, because dropping its profile would change the colours", () => {
    const facts = readJpegFacts(jpegWith(profile(DISPLAY_P3, "para")));
    expect(facts).toMatchObject({ hasIccProfile: true, iccIsSrgb: false });
    expect(jpegEmbedProblem(facts)).toMatch(/colour profile other than sRGB/);
  });

  it("treats a profile with a missing piece as unknown, not as sRGB", () => {
    const facts = readJpegFacts(jpegWith(profile(SRGB, "para"), 2, 1));
    expect(facts).toMatchObject({ hasIccProfile: true, iccIsSrgb: false });
    expect(jpegEmbedProblem(facts)).toMatch(/colour profile/);
  });

  it("warns about a non-sRGB profile when the file is checked, and stays quiet about sRGB", () => {
    const quiet = sniffImageFile(jpegWith(profile(SRGB, "para")), "a.jpg", "image/jpeg");
    expect(quiet.warnings.join(" ")).not.toMatch(/colour profile/);
    expect(quiet.detail.iccIsSrgb).toBe(true);
    const loud = sniffImageFile(jpegWith(profile(DISPLAY_P3, "para")), "a.jpg", "image/jpeg");
    expect(loud.warnings.join(" ")).toMatch(/colour profile other than sRGB/);
  });
});
