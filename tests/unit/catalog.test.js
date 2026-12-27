import { expect, test } from "vitest";
import { buildCatalog } from "../../src/catalog.js";

const modules = import.meta.glob("../../src/games/*.js", { eager: true });
const games = buildCatalog(modules);

test("les 18 modules sont tous disponibles et ont un identifiant unique", () => {
  expect(Object.keys(modules)).toHaveLength(18);
  expect(games).toHaveLength(18);
  for (const game of games) {
    expect(game.id).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
    expect(game.name.trim()).toBeTruthy();
    expect(game.category.trim()).toBeTruthy();
    expect(game.create).toBeTypeOf("function");
  }
  expect(new Set(games.map(g => g.id)).size).toBe(games.length);
});

test.each(["obstacle", "hellyeah", "color-infection", "color-infection-v2"])(
  "identifiant stable de %s", id => {
    expect(modules["../../src/games/" + id + ".js"].id).toBe(id);
  }
);

test("catégorie de secours, tri français et exclusion des modules incomplets", () => {
  const game = { id: "z", name: "Zulu", create() {} };
  const result = buildCatalog([
    Object.freeze(game),
    { ...game, id: "a", name: "Écho", category: " " },
    { ...game, id: "b", name: "Beta", category: "Course" },
    { id: "incomplet", name: "Sans create" },
  ]);
  expect(result.map(g => [g.id, g.category])).toEqual([
    ["a", "Autres"], ["z", "Autres"], ["b", "Course"],
  ]);
});
