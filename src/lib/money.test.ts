import { describe, expect, it } from "vitest";
import { centsToInput, formatMAD, parseMADToCents } from "./money";

describe("formatMAD", () => {
  it("shows whole dirhams without decimals", () => {
    expect(formatMAD(12000)).toBe("120 MAD");
    expect(formatMAD(0)).toBe("0 MAD");
  });
  it("shows centimes only when present", () => {
    expect(formatMAD(12050)).toBe("120.50 MAD");
    expect(formatMAD(5)).toBe("0.05 MAD");
  });
  it("groups thousands", () => {
    expect(formatMAD(125000)).toBe("1,250 MAD");
  });
  it("never renders NaN", () => {
    expect(formatMAD(Number.NaN)).toBe("0 MAD");
  });
});

describe("parseMADToCents", () => {
  it.each([
    ["120", 12000],
    ["120.5", 12050],
    ["120,50", 12050],
    [" 1 200 ", 120000],
    ["0", 0],
    ["0.05", 5],
    [99.99, 9999],
  ])("parses %s", (input, expected) => {
    expect(parseMADToCents(input)).toBe(expected);
  });
  it.each(["", "abc", "-5", "1.234", "1..2", "12e3", "NaN"])("rejects %j", (input) => {
    expect(parseMADToCents(input)).toBeNull();
  });
  it("rejects absurdly large prices", () => {
    expect(parseMADToCents("999999999999")).toBeNull();
  });
  it("round-trips through centsToInput", () => {
    for (const cents of [0, 5, 100, 12050, 99999]) {
      expect(parseMADToCents(centsToInput(cents))).toBe(cents);
    }
  });
});
