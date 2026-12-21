import { describe, expect, it } from "vitest";
import { GALLERY_KINDS, galleryAlt, galleryKindOf, galleryPath, galleryPlan, isGeneratedPath, missingGalleryKinds, orderGallery } from "@/lib/gallery/kinds";

const PRODUCT = "6f1c2c1e-7b0d-4a77-9a55-0d6c0b8d1e11";
const sha = "ab".repeat(32);

describe("gallery paths", () => {
  it("round-trips every kind through its storage path", () => {
    for (const { kind } of GALLERY_KINDS) {
      const path = galleryPath(PRODUCT, kind, sha);
      expect(path).toBe(`${PRODUCT}/gallery/${kind}-${"ab".repeat(8)}.jpg`);
      expect(galleryKindOf(path)).toBe(kind);
      expect(isGeneratedPath(path)).toBe(true);
    }
  });

  it("treats everything else as a picture the administrator uploaded", () => {
    expect(galleryKindOf(`products/${PRODUCT}/cover.webp`)).toBeNull();
    expect(galleryKindOf(`${PRODUCT}/gallery/something-else-aabbccdd.jpg`)).toBeNull();
    expect(galleryKindOf(`${PRODUCT}/gallery/poster-wall-xyz.jpg`)).toBeNull();
    expect(galleryKindOf("../poster-wall-aabbccdd11.jpg")).toBeNull();
    expect(galleryKindOf(null)).toBeNull();
  });

  it("gives posters four pictures and stickers four, each with alt text that names the product", () => {
    expect(galleryPlan("poster").map((k) => k.kind)).toEqual(["poster-frame", "poster-wall", "poster-detail", "poster-lifestyle"]);
    expect(galleryPlan("sticker").map((k) => k.kind)).toEqual(["sticker-hero", "sticker-laptop", "sticker-phone", "sticker-notebook"]);
    expect(galleryAlt("Better Call Saul", "poster-wall")).toBe("Better Call Saul: framed poster on a living-room wall");
  });
});

describe("gallery completeness", () => {
  it("lists what a product lacks", () => {
    const some = [galleryPath(PRODUCT, "poster-frame", sha), galleryPath(PRODUCT, "poster-wall", sha), "products/x/cover.webp"];
    expect(missingGalleryKinds("poster", some).map((k) => k.kind)).toEqual(["poster-detail", "poster-lifestyle"]);
    expect(missingGalleryKinds("poster", [])).toHaveLength(4);
  });

  it("is complete only with every generated picture, and a poster's pictures do not complete a sticker", () => {
    const all = galleryPlan("poster").map((k) => galleryPath(PRODUCT, k.kind, sha));
    expect(missingGalleryKinds("poster", all)).toEqual([]);
    expect(missingGalleryKinds("sticker", all)).toHaveLength(4);
  });
});

describe("gallery order", () => {
  it("puts the generated set first, in plan order, and keeps the administrator's own order after it", () => {
    const rows = [
      { path: "products/x/b.webp", sort_order: 1 },
      { path: galleryPath(PRODUCT, "poster-lifestyle", sha), sort_order: 1002 },
      { path: "products/x/a.webp", sort_order: 0 },
      { path: galleryPath(PRODUCT, "poster-frame", sha), sort_order: 1000 },
      { path: galleryPath(PRODUCT, "poster-wall", sha), sort_order: 1001 },
    ];
    const out = orderGallery("poster", rows);
    expect(out.map((r) => galleryKindOf(r.path) ?? r.path)).toEqual(["poster-frame", "poster-wall", "poster-lifestyle", "products/x/a.webp", "products/x/b.webp"]);
    expect(out.map((r) => r.sort_order)).toEqual([0, 1, 2, 3, 4]);
  });
});
