import { beforeEach, describe, expect, it } from "vitest";
import { sha256Hex } from "@/lib/print/deflate";
import { buildJob } from "@/lib/print/job";
import { assembleJobInput, clearRunnerCache, parseVectorSvg, type RunnerDeps, type RunnerLine, type RunnerVersion } from "@/lib/print/job-runner";
import { OUTLINE_ALGORITHM, outlineFingerprint, prepareSticker } from "@/lib/print/prepare";
import { buildStickerOutlines } from "@/lib/print/sticker";
import { DEFAULT_PRINT_SETTINGS, DEFAULT_STICKER_CONFIG, defaultArtworkConfig, type Raster } from "@/lib/print/types";
import { characterArt, circleArt, opaquePhoto } from "./fixtures";

const SETTINGS = DEFAULT_PRINT_SETTINGS;
const VERSION_ID = "11111111-1111-4111-8111-111111111111";
const POSTER_VERSION_ID = "22222222-2222-4222-8222-222222222222";
const PRODUCT_ID = "33333333-3333-4333-8333-333333333333";

interface Store {
  files: Map<string, Uint8Array>;
  rasters: Map<string, Raster>;
}

const blobOf = (bytes: Uint8Array) => new Blob([bytes as BlobPart]);

function deps(store: Store): RunnerDeps {
  return {
    async readFile(path) {
      const b = store.files.get(path);
      if (!b) throw new Error(`File not found: ${path.split("/").pop()}`);
      return blobOf(b);
    },
    async decode(blob) {
      const bytes = new Uint8Array(await blob.arrayBuffer());
      for (const [path, raster] of store.rasters) if (store.files.get(path)?.every((v, i) => v === bytes[i]) && store.files.get(path)!.length === bytes.length) return { raster, downscaled: false };
      throw new Error("cannot decode");
    },
    async outlines({ raster, widthMm, heightMm, config, keepoutMm }) {
      return buildStickerOutlines(raster, widthMm, heightMm, config, { keepoutMm });
    },
    fingerprint: (o) => outlineFingerprint(o),
    sha256: (b) => sha256Hex(b),
  };
}

/** An approved sticker version whose "stored files" live in the fake store. */
async function approvedSticker(store: Store, opts: { widthMm?: number; mode?: "raster" | "vector"; id?: string } = {}) {
  const id = opts.id ?? VERSION_ID;
  const art = characterArt(800);
  const prep = prepareSticker({ source: "transparent", raster: art, widthMm: opts.widthMm ?? 60, config: DEFAULT_STICKER_CONFIG, keepoutMm: 1.5 });
  const path = `${PRODUCT_ID}/${id}/prepared.png`;
  const bytes = new TextEncoder().encode(`fake png for ${id}`); // the fake decoder maps these bytes back to the raster
  store.files.set(path, bytes);
  store.rasters.set(path, prep.artwork);
  let vectorPath: string | null = null;
  if (opts.mode === "vector") {
    vectorPath = `${PRODUCT_ID}/${id}/vector.svg`;
    store.files.set(vectorPath, new TextEncoder().encode(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 800" width="800" height="800"><g fill="#6b3fa0" fill-rule="evenodd"><path d="M100 100H700V700H100Z"/></g></svg>`));
  }
  const config = { ...defaultArtworkConfig("sticker"), print: { mode: opts.mode ?? "raster" } };
  const version: RunnerVersion = {
    id,
    version: 1,
    kind: "sticker",
    status: "approved",
    prepared_path: path,
    prepared_sha256: await sha256Hex(bytes),
    vector_path: vectorPath,
    print_mode: opts.mode ?? "raster",
    width_mm: prep.widthMm,
    height_mm: prep.heightMm,
    config: config as unknown as RunnerVersion["config"],
    outline_algorithm: OUTLINE_ALGORITHM,
    outline_fingerprint: await outlineFingerprint(prep.outlines),
  };
  return { version, prep };
}

const line = (version: RunnerVersion | null, over: Partial<RunnerLine> = {}): RunnerLine => ({
  id: crypto.randomUUID(),
  productName: "Purple friend",
  kind: "sticker",
  sizeLabel: "6 cm",
  material: "Vinyl",
  quantity: 4,
  widthMm: null,
  heightMm: null,
  problem: null,
  version,
  ...over,
});

const base = { reference: "Order-1234", createdAt: "2026-12-20T10:00:00.000Z", sheetChoice: "auto" as const, settings: SETTINGS };

let store: Store;
beforeEach(() => {
  clearRunnerCache();
  store = { files: new Map(), rasters: new Map() };
});

describe("assembling a job from approved artwork", () => {
  it("rebuilds the approved cut path, merges repeated lines and builds valid PDFs", async () => {
    const { version, prep } = await approvedSticker(store);
    const { input, notes } = await assembleJobInput({ ...base, lines: [line(version, { quantity: 3 }), line(version, { quantity: 5 })] }, deps(store));
    expect(notes).toEqual([]);
    expect(input.unprocessable).toEqual([]);
    expect(input.stickers).toHaveLength(1);
    expect(input.stickers[0].quantity).toBe(8);
    expect(input.stickers[0].widthMm).toBeCloseTo(prep.widthMm, 6);
    expect(await outlineFingerprint(input.stickers[0].outlines)).toBe(version.outline_fingerprint);
    const out = await buildJob(input);
    expect(out.problems).toEqual([]);
    expect(out.ok).toBe(true);
    expect(out.files.filter((f) => f.kind === "stickers" || f.kind === "cutlines").every((f) => f.validation?.ok)).toBe(true);
    expect(out.summary.rows.reduce((n, r) => n + r.quantity, 0)).toBe(8);
  });

  const finishedBox = (d: { outlines: { bounds: { minX: number; maxX: number; minY: number; maxY: number } } }) => ({ w: d.outlines.bounds.maxX - d.outlines.bounds.minX, h: d.outlines.bounds.maxY - d.outlines.bounds.minY });

  it("scales to the ordered FINISHED size (border included) and keeps the proportions", async () => {
    const { version } = await approvedSticker(store, { widthMm: 60 });
    const { input } = await assembleJobInput({ ...base, lines: [line(version, { widthMm: 90 }), line(version, { widthMm: 40, sizeLabel: "4 cm" })] }, deps(store));
    expect(input.unprocessable).toEqual([]);
    const widths = input.stickers.map((s) => finishedBox(s).w).sort((a, b) => a - b);
    expect(widths[0]).toBeCloseTo(40, 0);
    expect(widths[1]).toBeCloseTo(90, 0);
    expect(Math.abs(widths[0] - 40)).toBeLessThan(0.3);
    expect(Math.abs(widths[1] - 90)).toBeLessThan(0.3);
    // the artwork inside is smaller by the border and cut margin on both sides, and keeps its proportions
    for (const s of input.stickers) expect(s.widthMm / s.heightMm).toBeCloseTo(version.width_mm! / version.height_mm!, 6);
    // two sizes of one design are two designs on the sheet, each with its own cut path
    expect(new Set(input.stickers.map((s) => s.id)).size).toBe(2);
    const out = await buildJob(input);
    expect(out.ok).toBe(true);
    // the summary reports the finished size
    const sizes = out.summary.rows.map((r) => Math.round(r.widthMm)).sort((a, b) => a - b);
    expect(sizes).toEqual([40, 90]);
  });

  it("warns when the ordered box has other proportions than the artwork", async () => {
    const { version } = await approvedSticker(store);
    const { input, notes } = await assembleJobInput({ ...base, lines: [line(version, { widthMm: 100, heightMm: 40 })] }, deps(store));
    expect(notes.join(" ")).toMatch(/different proportions/);
    expect(finishedBox(input.stickers[0]).h).toBeLessThanOrEqual(40.3);
  });

  it("refuses an ordered size that is smaller than the border itself", async () => {
    const { version } = await approvedSticker(store);
    const { input } = await assembleJobInput({ ...base, lines: [line(version, { widthMm: 4 })] }, deps(store));
    expect(input.stickers).toHaveLength(0);
    expect(input.unprocessable[0].reason).toMatch(/not larger than the sticker's border/);
  });

  it("refuses artwork whose stored file changed since approval", async () => {
    const { version } = await approvedSticker(store);
    store.files.set(version.prepared_path!, new TextEncoder().encode("tampered"));
    const { input } = await assembleJobInput({ ...base, lines: [line(version)] }, deps(store));
    expect(input.stickers).toHaveLength(0);
    expect(input.unprocessable[0].reason).toMatch(/checksum changed/);
  });

  it("refuses a cut path that no longer matches what was approved", async () => {
    const { version } = await approvedSticker(store);
    const { input } = await assembleJobInput({ ...base, lines: [line({ ...version, outline_fingerprint: "0".repeat(32) })] }, deps(store));
    expect(input.stickers).toHaveLength(0);
    expect(input.unprocessable[0].reason).toMatch(/not the one that was approved/);
    const stale = await assembleJobInput({ ...base, lines: [line({ ...version, outline_algorithm: OUTLINE_ALGORITHM + 1 })] }, deps(store));
    expect(stale.input.unprocessable[0].reason).toMatch(/method changed/);
  });

  it("reports lines without artwork, drafts and unreadable files instead of dropping them", async () => {
    const { version } = await approvedSticker(store);
    const { input } = await assembleJobInput(
      {
        ...base,
        lines: [
          line(null, { productName: "Mystery sticker", problem: "No approved artwork for this product." }),
          line(null, { productName: "Other" }),
          line({ ...version, status: "draft" }),
          line({ ...version, prepared_path: `${PRODUCT_ID}/${VERSION_ID}/missing.png`, prepared_sha256: "a".repeat(64) }),
        ],
      },
      deps(store),
    );
    expect(input.stickers).toHaveLength(0);
    expect(input.unprocessable).toHaveLength(4);
    expect(input.unprocessable[0]).toEqual({ design: "Mystery sticker (6 cm)", reason: "No approved artwork for this product." });
    expect(input.unprocessable[1].reason).toMatch(/No approved artwork/);
    expect(input.unprocessable[2].reason).toMatch(/never approved/);
    expect(input.unprocessable[3].reason).toMatch(/could not be read/);
    const out = await buildJob(input);
    expect(out.ok).toBe(false);
    expect(out.summary.unprocessed).toHaveLength(4);
  });

  it("uses the vector file when the version was approved for vector printing", async () => {
    const { version } = await approvedSticker(store, { mode: "vector" });
    const { input } = await assembleJobInput({ ...base, lines: [line(version)] }, deps(store));
    expect(input.stickers[0].art.mode).toBe("vector");
    const missing = await assembleJobInput({ ...base, lines: [line({ ...version, vector_path: null })] }, deps(store));
    expect(missing.input.stickers).toHaveLength(0);
    expect(missing.input.unprocessable[0].reason).toMatch(/vector file is missing/);
  });

  it("gives every sticker the same keep-out distance, even when their bleeds differ", async () => {
    const a = await approvedSticker(store, { id: VERSION_ID });
    const b = await approvedSticker(store, { id: "44444444-4444-4444-8444-444444444444" });
    const wide = { ...(b.version.config as object), sticker: { ...DEFAULT_STICKER_CONFIG, bleedMm: 2.5 } } as unknown as RunnerVersion["config"];
    const { input } = await assembleJobInput({ ...base, lines: [line(a.version), line({ ...b.version, config: wide }, { productName: "Other" })] }, deps(store));
    expect(input.unprocessable).toEqual([]);
    expect(input.stickers).toHaveLength(2);
    expect(new Set(input.stickers.map((s) => s.outlines.keepoutMm)).size).toBe(1);
    expect(input.stickers[0].outlines.keepoutMm).toBeGreaterThanOrEqual(2.5);
  });

  async function approvedPoster(px: [number, number]) {
    const photo = opaquePhoto(px[0], px[1]);
    const raster: Raster = { width: px[0], height: px[1], data: photo.data };
    const path = `${PRODUCT_ID}/${POSTER_VERSION_ID}/prepared.png`;
    const bytes = new TextEncoder().encode("poster png");
    store.files.set(path, bytes);
    store.rasters.set(path, raster);
    const cfg = { ...defaultArtworkConfig("poster"), print: { mode: "raster" as const } };
    const version: RunnerVersion = { id: POSTER_VERSION_ID, version: 1, kind: "poster", status: "approved", prepared_path: path, prepared_sha256: await sha256Hex(bytes), vector_path: null, print_mode: "raster", width_mm: 200, height_mm: 300, config: cfg as unknown as RunnerVersion["config"], outline_algorithm: null, outline_fingerprint: null };
    return version;
  }

  it("builds one poster PDF per size from the approved picture, never mixing sizes", async () => {
    const version = await approvedPoster([1200, 1800]);
    const { input } = await assembleJobInput(
      {
        ...base,
        lines: [
          line(version, { kind: "poster", productName: "Sunset", sizeLabel: "A5", widthMm: 148, heightMm: 210, quantity: 2 }),
          line(version, { kind: "poster", productName: "Sunset", sizeLabel: "20×30 cm", widthMm: 200, heightMm: 300, quantity: 1 }),
          line(version, { kind: "poster", productName: "Sunset", sizeLabel: "No size", widthMm: null, heightMm: null, quantity: 1 }),
        ],
      },
      deps({ ...store }),
    );
    // the third line falls back to the version's own size (200 × 300), which is the same poster as the second
    expect(input.posters.map((p) => `${p.trimWidthMm}x${p.trimHeightMm}:${p.quantity}`).sort()).toEqual(["148x210:2", "200x300:2"]);
    const out = await buildJob(input);
    expect(out.files.filter((f) => f.kind === "poster")).toHaveLength(2);
    expect(out.problems).toEqual([]);
    expect(out.ok).toBe(true);
    for (const f of out.files.filter((x) => x.kind === "poster")) expect(f.validation?.ok).toBe(true);
  });

  it("flags a poster picture that is too small for its print size instead of printing it soft", async () => {
    const version = await approvedPoster([600, 900]);
    const { input } = await assembleJobInput({ ...base, lines: [line(version, { kind: "poster", productName: "Sunset", sizeLabel: "50×75 cm", widthMm: 500, heightMm: 750 })] }, deps({ ...store }));
    const out = await buildJob(input);
    expect(out.ok).toBe(false);
    expect(out.problems.join(" ")).toMatch(/72 dpi/);
  });
});

describe("reading a traced SVG", () => {
  it("returns the markup and the picture's own size", () => {
    const v = parseVectorSvg(`<?xml version="1.0"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480" width="640" height="480"><g fill="#000"><path d="M0 0H10V10Z"/></g></svg>\n`);
    expect(v).toEqual({ inner: `<g fill="#000"><path d="M0 0H10V10Z"/></g>`, width: 640, height: 480 });
    expect(parseVectorSvg(`<svg width="30" height="20"></svg>`)).toEqual({ inner: "", width: 30, height: 20 });
  });
  it("rejects what it cannot place exactly", () => {
    expect(parseVectorSvg("not svg")).toBeNull();
    expect(parseVectorSvg(`<svg viewBox="10 10 100 100"></svg>`)).toBeNull();
    expect(parseVectorSvg(`<svg viewBox="0 0 0 0"></svg>`)).toBeNull();
  });
  it("keeps an unused fixture import honest", () => {
    expect(circleArt(10).width).toBe(10);
  });
});
