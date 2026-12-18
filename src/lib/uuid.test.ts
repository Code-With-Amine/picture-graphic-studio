import { afterEach, describe, expect, it, vi } from "vitest";
import { UUID_PATTERN, uuid } from "./uuid";

afterEach(() => vi.unstubAllGlobals());

describe("uuid", () => {
  it("produces canonical lower-case v4 UUIDs that the storage policy accepts", () => {
    for (let i = 0; i < 20; i++) expect(uuid()).toMatch(UUID_PATTERN);
  });

  it("still works without crypto.randomUUID (plain-http contexts)", () => {
    const real = globalThis.crypto;
    vi.stubGlobal("crypto", { getRandomValues: (a: Uint8Array) => real.getRandomValues(a) });
    const ids = new Set(Array.from({ length: 100 }, () => uuid()));
    expect(ids.size).toBe(100);
    for (const id of ids) {
      expect(id).toMatch(UUID_PATTERN);
      expect(id[14]).toBe("4"); // version
      expect("89ab").toContain(id[19]); // variant
    }
  });

  it("falls back to Math.random if there is no crypto at all", () => {
    vi.stubGlobal("crypto", undefined);
    expect(uuid()).toMatch(UUID_PATTERN);
  });
});
