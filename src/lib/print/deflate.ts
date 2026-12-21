/** zlib (RFC 1950) compression through the platform's CompressionStream: browsers, workers and Node 18+. */

async function pipe(data: Uint8Array, stream: CompressionStream | DecompressionStream): Promise<Uint8Array> {
  const out = new Blob([data as BlobPart]).stream().pipeThrough(stream);
  return new Uint8Array(await new Response(out).arrayBuffer());
}

export const deflate = (data: Uint8Array) => pipe(data, new CompressionStream("deflate"));
export const inflate = (data: Uint8Array) => pipe(data, new DecompressionStream("deflate"));

/** SHA-256 of some bytes, lower-case hex. */
export async function sha256Hex(data: Uint8Array): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", data as BufferSource));
  return Array.from(digest, (b) => b.toString(16).padStart(2, "0")).join("");
}
