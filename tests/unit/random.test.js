import { expect, test } from "vitest";
import { createRandom, normalizeSeed, resolveSeed } from "../../src/core/random.js";

test("normalisation textuelle et Unicode", () => {
  expect(normalizeSeed("  e\u0301  ")).toBe("é");
  expect(resolveSeed(0)).toBe("0");
  expect(resolveSeed("001")).toBe("001");
  expect(resolveSeed("   ")).toMatch(/^\d+$/);
});

test("séquence de référence et intervalle semi-ouvert", () => {
  const random = createRandom(42);
  expect([random(), random(), random()]).toEqual([
    0.4503544874023646, 0.7825605175457895, 0.23769530397839844,
  ]);
  expect(Array.from({ length: 10000 }, random).every(x => x >= 0 && x < 1)).toBe(true);
});

test("flux indépendants et reproductibles", () => {
  const a = createRandom(" 42 ");
  const b = createRandom(42);
  const visual = createRandom(42, "visual");
  expect(visual()).not.toBe(a());
  b();
  expect(a()).toBe(b());
});
