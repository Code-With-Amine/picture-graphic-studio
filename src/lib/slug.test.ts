import { describe, expect, it } from "vitest";
import { isValidSlug, slugify } from "./slug";

describe("slugify", () => {
  it.each([
    ["Desert Dusk", "desert-dusk"],
    ["  Été à Marrakech!  ", "ete-a-marrakech"],
    ["Black & White", "black-and-white"],
    ["a---b___c", "a-b-c"],
    ["100% Moroccan", "100-moroccan"],
  ])("%j -> %j", (input, expected) => {
    expect(slugify(input)).toBe(expected);
  });
  it("returns an empty string when nothing usable remains (caller must fall back)", () => {
    expect(slugify("مرحبا")).toBe("");
    expect(slugify("***")).toBe("");
  });
  it("respects the max length without leaving a trailing hyphen", () => {
    const slug = slugify("word ".repeat(40), 21);
    expect(slug.length).toBeLessThanOrEqual(21);
    expect(slug.endsWith("-")).toBe(false);
  });
  it("always produces a value isValidSlug accepts", () => {
    expect(isValidSlug(slugify("Anything Goes 123"))).toBe(true);
  });
});

describe("isValidSlug", () => {
  it.each(["a", "a-b", "poster-2026"])("accepts %s", (s) => expect(isValidSlug(s)).toBe(true));
  it.each(["", "A", "a b", "-a", "a-", "a--b", "é"])("rejects %j", (s) => expect(isValidSlug(s)).toBe(false));
});
