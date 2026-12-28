import { test, expect } from "vitest";
import { Engine } from "../../src/core/engine.js";
import { games, settingsFrom } from "../../src/core/config.js";
import { outcome, family, gamesEN } from "../../src/core/outcome.js";
import { observe } from "../../src/core/telemetry.js";
import tracks from "../../public/rhythm-tracks.json";
import base from "../../examples/plinko-65s.json";

function setup(mode, texts = []) {
  const ctx = new Proxy({ fillText: text => texts.push(String(text)), measureText: () => ({ width: 52 }) },
    { get: (target, key) => target[key] ?? (() => ctx) });
  const e = new Engine({ getContext: () => ctx }, { ...settingsFrom(base), seed: "english" });
  e.rhythmTrack = { ...structuredClone(tracks[0]), name: "Chanson française" };
  e.renderLocale = "en";
  e.setMode(mode);
  return e;
}

test.each(games.map(g => [g.id, g]))("%s — locale vidéo et absence de victoire initiale", (id, g) => {
  const texts = [];
  const e = setup(g, texts);
  expect(outcome(e, 0)).toBeNull();
  for (let i = 1; i <= 120; i++) e.update(1 / 120);
  e.render();
  expect(gamesEN[id]).toBeTruthy();
  expect(texts.join(" ")).not.toMatch(/Arène|VOIX|BALLES|française|gagne|[àéèê]/i);
  expect(texts.join(" ")).toContain(family(id) === "infection" ? "WHICH COLOR" : gamesEN[id].toUpperCase());
});

test.each(["color-infection", "color-infection-v2"])("%s — télémétrie passive et résultat réel", id => {
  const game = games.find(g => g.id === id);
  const a = setup(game), b = setup(game);
  const events = [];
  const t = observe(a, 87, event => events.push(event));
  for (let i = 0; i < t.tick; i++) b.update(1 / 120);
  expect(t.end).toBeTruthy();
  expect(events[0].type).toBe("start");
  expect(events.at(-1)).toMatchObject({ type: "end", tick: t.tick });
  expect(events.filter(e => e.type === "infection")).toHaveLength(b.infectionCount);
  expect(events.some(e => e.type === "leader")).toBe(true);
  expect(a.balls).toEqual(b.balls);
  expect(a.random()).toBe(b.random());
  expect(b.winner).toBeNull();
  expect(t.end.winner).toBe(b.winningColorId);
  expect(t.end.label).toMatch(/^[A-Z]+ WINS!$/);
  b.balls[0].colorId = -1;
  expect(outcome(b, t.tick)).toBeNull();
});

test("aucun joueur fictif pour un objectif collectif ou une fausse victoire", () => {
  for (const id of ["cascade", "glass-break", "knockout", "plinko", "merge-arena"]) {
    const e = setup(games.find(g => g.id === id));
    e.winner = e.balls[0];
    expect(outcome(e, 1)).toBeNull();
    if (id === "cascade") {
      e.rings.forEach(r => r.alive = false);
      e._ringsFinished = true;
      expect(outcome(e, 1)).toEqual({ kind: "objective", label: "ALL RINGS CLEARED!", tick: 1 });
    }
  }
});
