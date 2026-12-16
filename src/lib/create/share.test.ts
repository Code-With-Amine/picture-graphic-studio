import { describe, expect, it, vi } from "vitest";
import { renderShareable, SHARE_ATTEMPTS, ShareTooLargeError } from "./share";

type Attempt = (typeof SHARE_ATTEMPTS)[number];
const mockRender = (impl: (a: Attempt) => Promise<Blob>) => vi.fn<(a: Attempt) => Promise<Blob>>(impl);

const blobOf = (bytes: number, type = "image/png") => new Blob([new Uint8Array(bytes)], { type });

describe("renderShareable", () => {
  it("returns the sharpest render that fits", async () => {
    const render = mockRender(async () => blobOf(100));
    const blob = await renderShareable(render, 1000);
    expect(blob.size).toBe(100);
    expect(render).toHaveBeenCalledTimes(1);
    expect(render).toHaveBeenCalledWith(SHARE_ATTEMPTS[0]);
  });

  it("falls back to smaller renders when the first ones are too big", async () => {
    const sizes = [5000, 3000, 900];
    let i = 0;
    const render = mockRender(async () => blobOf(sizes[i++]));
    const blob = await renderShareable(render, 1000);
    expect(blob.size).toBe(900);
    expect(render).toHaveBeenCalledTimes(3);
    expect(render.mock.calls[2][0]).toEqual({ format: "jpeg", scale: 2, quality: 0.9 });
  });

  it("gives a clear error when nothing fits", async () => {
    const render = mockRender(async () => blobOf(5000));
    await expect(renderShareable(render, 1000)).rejects.toBeInstanceOf(ShareTooLargeError);
    expect(render).toHaveBeenCalledTimes(SHARE_ATTEMPTS.length);
  });

  it("ignores empty renders", async () => {
    const sizes = [0, 10];
    let i = 0;
    const blob = await renderShareable(async () => blobOf(sizes[i++]), 1000);
    expect(blob.size).toBe(10);
  });

  it("never offers a lossy format before trying PNG at both sizes", () => {
    expect(SHARE_ATTEMPTS.map((a) => a.format)).toEqual(["png", "png", "jpeg", "jpeg"]);
  });
});
