/**
 * What an uploaded picture REALLY is, read from its bytes — never from its extension or its declared
 * type. Checks the format signature, the declared size, the integrity of the data (PNG chunk checksums,
 * JPEG end marker) and whether the format can carry transparency at all.
 */
import { crc32 } from "../export/metadata";
import { readJpegFacts } from "./image";

export type ImageFormat = "png" | "jpeg" | "webp" | "gif" | "svg" | "unknown";

export interface FileFacts {
  format: ImageFormat;
  width: number;
  height: number;
  bytes: number;
  /** The FORMAT carries an alpha channel / transparent palette entry: not proof that any pixel is transparent. */
  canCarryAlpha: boolean;
  animated: boolean;
  /** Problems that make the file unusable. */
  errors: string[];
  /** Things worth telling the administrator (mismatched extension, CMYK, rotation flag…). */
  warnings: string[];
  detail: Record<string, string | number | boolean>;
}

const PNG_SIG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const ascii = (b: Uint8Array, o: number, n: number) => String.fromCharCode(...b.subarray(o, o + n));
const u32 = (b: Uint8Array, o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const u16le = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u24le = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);

/** Largest picture the print studio will decode, in pixels (about 5000 × 5000). */
export const MAX_PRINT_PIXELS = 25_000_000;

const EXT_FORMAT: Record<string, ImageFormat> = { png: "png", jpg: "jpeg", jpeg: "jpeg", jpe: "jpeg", webp: "webp", gif: "gif", svg: "svg" };
const MIME_FORMAT: Record<string, ImageFormat> = { "image/png": "png", "image/jpeg": "jpeg", "image/webp": "webp", "image/gif": "gif", "image/svg+xml": "svg" };

function blank(format: ImageFormat, bytes: number): FileFacts {
  return { format, width: 0, height: 0, bytes, canCarryAlpha: false, animated: false, errors: [], warnings: [], detail: {} };
}

function readPng(b: Uint8Array, f: FileFacts) {
  let o = 8;
  let sawIhdr = false;
  let sawIdat = false;
  let sawIend = false;
  let colorType = -1;
  let trns = false;
  while (o + 12 <= b.length) {
    const len = u32(b, o);
    const type = ascii(b, o + 4, 4);
    if (o + 12 + len > b.length) {
      f.errors.push("The PNG data is cut short (the file was not fully uploaded or is damaged).");
      return;
    }
    const data = b.subarray(o + 8, o + 8 + len);
    const crc = u32(b, o + 8 + len);
    if (crc32(b.subarray(o + 4, o + 8 + len)) !== crc) {
      f.errors.push(`The PNG is damaged (checksum mismatch in the ${type} block).`);
      return;
    }
    if (type === "IHDR") {
      sawIhdr = true;
      f.width = u32(data, 0);
      f.height = u32(data, 4);
      f.detail.bitDepth = data[8];
      colorType = data[9];
      f.detail.colorType = colorType;
      f.detail.interlaced = data[12] === 1;
    } else if (type === "tRNS") trns = true;
    else if (type === "acTL") f.animated = true;
    else if (type === "IDAT") sawIdat = true;
    else if (type === "IEND") {
      sawIend = true;
      break;
    }
    o += 12 + len;
  }
  if (!sawIhdr) f.errors.push("The PNG has no header block.");
  else if (!sawIdat) f.errors.push("The PNG has no picture data.");
  else if (!sawIend) f.errors.push("The PNG is cut short (no end marker).");
  f.canCarryAlpha = colorType === 4 || colorType === 6 || trns;
  f.detail.hasTransparencyChunk = trns;
  if (f.animated) f.warnings.push("This is an animated PNG; only its first frame is used.");
}

function readJpeg(b: Uint8Array, f: FileFacts) {
  const j = readJpegFacts(b);
  if (!j) {
    f.errors.push("The JPEG header could not be read.");
    return;
  }
  f.width = j.width;
  f.height = j.height;
  f.detail.components = j.components;
  f.detail.orientation = j.orientation;
  f.detail.hasIccProfile = j.hasIccProfile;
  f.detail.iccIsSrgb = j.iccIsSrgb;
  if (j.hasIccProfile && !j.iccIsSrgb) f.warnings.push("This picture carries a colour profile other than sRGB (a wide-gamut camera or phone profile, for example). The studio converts its colours to sRGB, the usual choice for print shops, so very saturated colours may print a little duller than on a wide-gamut screen.");
  if (b.length < 4 || b[b.length - 2] !== 0xff || b[b.length - 1] !== 0xd9) {
    // Some encoders pad after EOI; accept an EOI near the end.
    const tail = b.subarray(Math.max(0, b.length - 64));
    let found = false;
    for (let i = 0; i + 1 < tail.length; i++) if (tail[i] === 0xff && tail[i + 1] === 0xd9) found = true;
    if (!found) f.errors.push("The JPEG is cut short (no end marker), so it may be incomplete.");
  }
  if (j.components === 4) f.warnings.push("This is a CMYK JPEG; colours may shift when it is converted for the screen.");
  if (j.orientation !== 1) f.warnings.push("The photo carries a rotation flag; it is turned upright before use.");
}

function readWebp(b: Uint8Array, f: FileFacts) {
  if (b.length < 30) {
    f.errors.push("The WebP file is too short.");
    return;
  }
  const riffLen = u32le(b, 4);
  if (riffLen + 8 > b.length + 1) f.errors.push("The WebP is cut short.");
  const chunk = ascii(b, 12, 4);
  if (chunk === "VP8X") {
    const flags = b[20];
    f.canCarryAlpha = (flags & 0x10) !== 0;
    f.animated = (flags & 0x02) !== 0;
    f.width = u24le(b, 24) + 1;
    f.height = u24le(b, 27) + 1;
  } else if (chunk === "VP8L") {
    if (b[20] !== 0x2f) f.errors.push("The lossless WebP header is invalid.");
    const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
    f.width = (bits & 0x3fff) + 1;
    f.height = ((bits >>> 14) & 0x3fff) + 1;
    f.canCarryAlpha = ((bits >>> 28) & 1) === 1;
  } else if (chunk === "VP8 ") {
    f.width = u16le(b, 26) & 0x3fff;
    f.height = u16le(b, 28) & 0x3fff;
    f.canCarryAlpha = false;
  } else f.errors.push("Unknown WebP layout.");
  if (f.animated) f.warnings.push("This is an animated WebP; only its first frame is used.");
}
const u32le = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

function readGif(b: Uint8Array, f: FileFacts) {
  if (b.length < 13) {
    f.errors.push("The GIF is too short.");
    return;
  }
  f.width = u16le(b, 6);
  f.height = u16le(b, 8);
  f.canCarryAlpha = true;
  f.warnings.push("GIF has at most one transparent colour and 256 colours: a PNG gives cleaner stickers.");
}

export function sniffImageFile(bytes: Uint8Array, name?: string, mime?: string): FileFacts {
  let format: ImageFormat = "unknown";
  if (PNG_SIG.every((v, i) => bytes[i] === v)) format = "png";
  else if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) format = "jpeg";
  else if (ascii(bytes, 0, 4) === "RIFF" && ascii(bytes, 8, 4) === "WEBP") format = "webp";
  else if (ascii(bytes, 0, 3) === "GIF") format = "gif";
  else {
    const head = ascii(bytes, 0, Math.min(bytes.length, 512)).trimStart().toLowerCase();
    if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("<svg"))) format = "svg";
  }
  const f = blank(format, bytes.length);
  if (format === "unknown") {
    f.errors.push("This is not a picture the studio can read. Use a PNG, JPEG or WebP file.");
    return f;
  }
  if (format === "svg") {
    f.errors.push("SVG files are vector already but cannot be prepared here. Export the artwork as a high-resolution PNG (with transparency for stickers) and upload that.");
    return f;
  }
  if (format === "png") readPng(bytes, f);
  else if (format === "jpeg") readJpeg(bytes, f);
  else if (format === "webp") readWebp(bytes, f);
  else readGif(bytes, f);

  if (!f.errors.length) {
    if (f.width < 1 || f.height < 1) f.errors.push("The picture has no pixels.");
    else if (f.width * f.height > MAX_PRINT_PIXELS) {
      f.errors.push(`This picture is ${(f.width * f.height / 1e6).toFixed(0)} megapixels (${f.width} × ${f.height}). The studio handles up to ${MAX_PRINT_PIXELS / 1e6} megapixels: reduce the size and upload again.`);
    }
  }
  // the name or declared type disagreeing with the bytes is worth saying, but the bytes win
  const ext = name?.split(".").pop()?.toLowerCase() ?? "";
  const claimed = (ext && EXT_FORMAT[ext]) || (mime ? MIME_FORMAT[mime.toLowerCase()] : undefined);
  if (claimed && claimed !== format) f.warnings.push(`The file is named like a ${claimed.toUpperCase()} but its contents are ${format.toUpperCase()}. The contents are what count, and they were used.`);
  if (format === "gif") f.animated = false;
  return f;
}
