import { describe, expect, it } from "vitest";
import {
  RecipeInput,
  detectPlatform,
  extractUrl,
  formatIngredient,
  formatQuantity,
  parseQuantity,
  scaleQuantity,
} from "./index";

describe("parseQuantity", () => {
  it.each([
    ["2", 2],
    ["1.5", 1.5],
    ["1,5", 1.5],
    ["1/2", 0.5],
    ["1 1/2", 1.5],
    ["1½", 1.5],
    ["½", 0.5],
    ["2-3", 2],
    ["2 to 3", 2],
  ])("parses %s", (input, expected) => {
    expect(parseQuantity(input)).toBeCloseTo(expected);
  });

  it.each(["", "a pinch", "1/0", "to taste", "1 2 3"])("rejects %s", (input) => {
    expect(parseQuantity(input)).toBeNull();
  });
});

describe("formatQuantity", () => {
  it.each([
    [2, "2"],
    [1.5, "1½"],
    [0.25, "¼"],
    [1 / 3, "⅓"],
    [2.999, "3"],
    [0.15, "0.15"],
    [22.5, "22.5"],
    [0, ""],
  ])("formats %d as %s", (value, expected) => {
    expect(formatQuantity(value)).toBe(expected);
  });
});

describe("scaleQuantity", () => {
  it("scales by servings", () => {
    expect(scaleQuantity(2, 4, 6)).toBe(3);
  });
  it("leaves quantity alone when base servings are unknown", () => {
    expect(scaleQuantity(2, null, 6)).toBe(2);
  });
  it("keeps null quantities null", () => {
    expect(scaleQuantity(null, 4, 2)).toBeNull();
  });
});

describe("formatIngredient", () => {
  it("renders quantity, unit, item and note with a factor", () => {
    expect(
      formatIngredient({ quantity: 0.75, unit: "cup", item: "flour", note: "sifted" }, 2),
    ).toBe("1½ cup flour, sifted");
  });
  it("renders bare items", () => {
    expect(formatIngredient({ quantity: null, unit: null, item: "salt", note: null })).toBe("salt");
  });
});

describe("platform detection", () => {
  it.each([
    ["https://www.instagram.com/reel/abc123/", "instagram"],
    ["https://vm.tiktok.com/ZMabc/", "tiktok"],
    ["https://www.tiktok.com/@chef/video/123", "tiktok"],
    ["https://fb.watch/xyz/", "facebook"],
    ["https://m.facebook.com/watch/?v=1", "facebook"],
  ])("detects %s", (url, platform) => {
    expect(detectPlatform(url)).toBe(platform);
  });

  it("rejects lookalike and unsupported hosts", () => {
    expect(detectPlatform("https://instagram.com.evil.io/reel/1")).toBeNull();
    expect(detectPlatform("https://youtube.com/watch?v=1")).toBeNull();
    expect(detectPlatform("javascript:alert(1)")).toBeNull();
  });

  it("extracts a URL from shared text", () => {
    expect(extractUrl("Check this out! https://www.instagram.com/reel/abc/?igsh=x).")).toBe(
      "https://www.instagram.com/reel/abc/?igsh=x",
    );
    expect(extractUrl("no link here")).toBeNull();
  });
});

describe("RecipeInput", () => {
  it("applies defaults and trims", () => {
    const parsed = RecipeInput.parse({ title: "  Pasta  " });
    expect(parsed).toMatchObject({ title: "Pasta", tags: [], ingredients: [], steps: [] });
  });
  it("rejects an empty title", () => {
    expect(RecipeInput.safeParse({ title: " " }).success).toBe(false);
  });
});
