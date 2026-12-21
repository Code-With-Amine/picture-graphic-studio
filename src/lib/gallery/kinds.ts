/**
 * The generated pictures of a product gallery: which ones a poster or a sticker gets, how they are named in the
 * public `product-images` bucket, and how to tell them from the pictures the administrator uploaded by hand.
 *
 * A generated picture lives at `<productId>/gallery/<kind>-<hash>.jpg`. The kind is in the file name, so no extra
 * database column is needed: the public gallery, the admin screens and the clean-up code all read it from the path.
 */

export type GalleryProductKind = "poster" | "sticker";

export type GalleryKind =
  | "poster-frame"
  | "poster-wall"
  | "poster-detail"
  | "poster-lifestyle"
  | "sticker-hero"
  | "sticker-laptop"
  | "sticker-phone"
  | "sticker-notebook";

export interface GalleryKindInfo {
  kind: GalleryKind;
  product: GalleryProductKind;
  /** Short name for admin screens. */
  label: string;
  /** What the picture shows, for the admin and for the alt text a visitor's screen reader reads. */
  caption: string;
}

export const GALLERY_KINDS: readonly GalleryKindInfo[] = [
  { kind: "poster-frame", product: "poster", label: "Framed poster", caption: "framed poster" },
  { kind: "poster-wall", product: "poster", label: "On the wall", caption: "framed poster hung in a real room" },
  { kind: "poster-detail", product: "poster", label: "Print detail", caption: "close-up of the print quality" },
  { kind: "poster-lifestyle", product: "poster", label: "Lifestyle", caption: "framed poster in a second real room" },
  { kind: "sticker-hero", product: "sticker", label: "Die-cut sticker", caption: "die-cut sticker" },
  { kind: "sticker-laptop", product: "sticker", label: "On a laptop", caption: "sticker on a laptop" },
  { kind: "sticker-phone", product: "sticker", label: "On a phone", caption: "sticker on a smartphone" },
  { kind: "sticker-notebook", product: "sticker", label: "On a notebook", caption: "sticker on a notebook" },
] as const;

export const galleryPlan = (product: GalleryProductKind): GalleryKindInfo[] => GALLERY_KINDS.filter((k) => k.product === product);

export const galleryInfo = (kind: GalleryKind): GalleryKindInfo => GALLERY_KINDS.find((k) => k.kind === kind)!;

/** All gallery pictures are 4:5, the shape of the product page's main picture, so nothing is ever cropped. */
export const GALLERY_SIZE = { width: 1600, height: 2000 } as const;

const KIND_PATTERN = GALLERY_KINDS.map((k) => k.kind).join("|");
const PATH_PATTERN = new RegExp(`^[0-9a-f-]{36}/gallery/(${KIND_PATTERN})-([0-9a-f]{8,64})\\.jpg$`);

export function galleryPath(productId: string, kind: GalleryKind, sha256: string): string {
  return `${productId}/gallery/${kind}-${sha256.slice(0, 16)}.jpg`;
}

/** The kind of a generated picture, or null for a picture the administrator uploaded. */
export function galleryKindOf(path: string | null | undefined): GalleryKind | null {
  const m = path ? PATH_PATTERN.exec(path) : null;
  return m ? (m[1] as GalleryKind) : null;
}

export const isGeneratedPath = (path: string | null | undefined): boolean => galleryKindOf(path) !== null;

export function galleryAlt(productName: string, kind: GalleryKind): string {
  return `${productName}: ${galleryInfo(kind).caption}`;
}

export interface GalleryImageRow {
  id?: string;
  path: string;
  alt_text?: string | null;
  sort_order: number;
}

/**
 * What a product's gallery lacks. Generated pictures that were kept, against the plan for the product's kind.
 * An empty list means the set is complete.
 */
export function missingGalleryKinds(product: GalleryProductKind, paths: Array<string | null | undefined>): GalleryKindInfo[] {
  const have = new Set(paths.map(galleryKindOf).filter((k): k is GalleryKind => !!k));
  return galleryPlan(product).filter((k) => !have.has(k.kind));
}

/**
 * The order of a gallery after the generated set is (re)placed: the generated pictures first, in plan order, then the
 * pictures the administrator uploaded, in the order they already had. Returns the new sort order for every row.
 */
export function orderGallery<T extends { path: string; sort_order: number }>(product: GalleryProductKind, rows: T[]): Array<T & { sort_order: number }> {
  const plan = galleryPlan(product).map((k) => k.kind);
  const generated = rows.filter((r) => galleryKindOf(r.path)).sort((a, b) => plan.indexOf(galleryKindOf(a.path)!) - plan.indexOf(galleryKindOf(b.path)!));
  const own = rows.filter((r) => !galleryKindOf(r.path)).sort((a, b) => a.sort_order - b.sort_order);
  return [...generated, ...own].map((r, i) => ({ ...r, sort_order: i }));
}

/** True for the URL of a generated gallery picture (already a final 1600×2000 JPEG, so it is served as it is). */
export const isGeneratedUrl = (url: string | null | undefined): boolean => !!url && /\/gallery\/(?:poster|sticker)-[a-z]+-[0-9a-f]{8,}\.jpg(?:\?|$)/.test(url);
