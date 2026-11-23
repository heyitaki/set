import { describe, expect, test } from "vitest";
import { CODE_ALPHABET, dailySeed, MODES, newSeed, parseSeed, randomCode } from "./seeds";

describe("seeds", () => {
  test("random codes use only the 31-character alphabet", () => {
    expect(CODE_ALPHABET).toHaveLength(31);
    const code = randomCode(2000);
    expect(code).toHaveLength(2000);
    expect([...code].every((c) => CODE_ALPHABET.includes(c))).toBe(true);
    expect(new Set(code).size).toBe(31);
  });

  test("new seeds round-trip through parseSeed", () => {
    for (const mode of MODES.filter((m) => m !== "daily")) {
      const seed = newSeed(mode);
      expect(seed).toMatch(new RegExp(`^${mode}:[${CODE_ALPHABET}]{12}$`));
      expect(parseSeed(seed)).toEqual({ mode });
    }
    expect(parseSeed(newSeed("findall", 1))).toEqual({ mode: "findall", targetMask: 1 });
    expect(parseSeed(newSeed("third", 15))).toEqual({ mode: "third", targetMask: 15 });
  });

  test("daily seed is the UTC date", () => {
    expect(dailySeed(new Date("2026-11-23T23:30:00-08:00"))).toBe("daily:2026-11-24");
    expect(parseSeed("daily:2026-11-24")).toEqual({ date: "2026-11-24", mode: "daily" });
  });

  test("malformed seeds are rejected", () => {
    for (const bad of [
      "",
      "golden",
      "solo:ABCDEFGHJKMN",
      "full:ABCDEFGHJKM",
      "full:ABCDEFGHJKM0",
      "full:ABCDEFGHJKMN:m3",
      "findall:ABCDEFGHJKMN:m0",
      "findall:ABCDEFGHJKMN:m16",
      "findall:ABCDEFGHJKMN:m03",
      "findall:ABCDEFGHJKMN:m3:x",
      "daily:2026-02-30",
      "daily:2026-1-01",
      "daily:2026-11-24:m3",
    ])
      expect(parseSeed(bad), bad).toBeNull();
  });
});
