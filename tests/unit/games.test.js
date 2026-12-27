import { expect, test } from "vitest";
import { Engine } from "../../src/core/engine.js";
import { profiles } from "../../src/core/config.js";
import tracks from "../../public/rhythm-tracks.json";

const modules = import.meta.glob("../../src/games/*.js", { eager: true });

// Le navigateur vérifie le vrai Canvas. Ici on isole la simulation.
function mockCanvas() {
  const ctx = new Proxy({ measureText: () => ({ width: 42 }) }, {
    get: (target, key) => target[key] ?? (() => ctx),
  });
  return { getContext: () => ctx };
}

function checkBalls(engine, tick) {
  for (const ball of engine.balls) {
    for (const key of ["x", "y", "px", "py", "vx", "vy", "r"]) {
      if (!Number.isFinite(ball[key])) {
        throw new Error("Pas " + tick + ", balle " + ball.id + ", " + key + "=" + ball[key]);
      }
    }
  }
}

test.each(Object.entries(modules))("%s — initialisation, 10 s et reset", (_, game) => {
  const engine = makeEngine(42);
  engine.setMode(game);
  const count = engine.balls.length;
  expect(count).toBeGreaterThan(0);
  checkBalls(engine, 0);
  for (let tick = 1; tick <= 1200; tick++) {
    engine.update(1 / 120);
    checkBalls(engine, tick);
    if (tick % 4 === 0) engine.render();
  }
  expect(engine.elapsed).toBeCloseTo(10, 8);
  const previous = engine.balls[0];
  engine.reset();
  expect(engine.elapsed).toBe(0);
  expect(engine.winner).toBeNull();
  expect(engine.impactCount).toBe(0);
  expect(engine.balls).toHaveLength(count);
  expect(engine.balls[0]).not.toBe(previous);
  checkBalls(engine, 0);
});

function makeEngine(seed) {
  const engine = new Engine(mockCanvas(), {
    seed, count: 5, gravity: 220, speed: 1, elasticity: 0.96, ballSize: 12,
    growth: 12, rotation: 0.8, collisions: true, trails: true,
  }, () => {});
  engine.rhythmTrack = structuredClone(tracks[0]);
  return engine;
}

function observe(engine) {
  const events = [];
  const dispatch = engine.onEvent;
  engine.onEvent = ({ ball, ...data }) => {
    events.push({ ...data, at: engine.elapsed, id: ball?.id, x: ball?.x, y: ball?.y });
    dispatch({ ...data, ball });
  };
  return events;
}

function simulate(engine, renderEvery) {
  for (let tick = 1; tick <= 1200; tick++) {
    engine.update(1 / 120);
    if (tick % renderEvery === 0) {
      engine.visualRandom();
      engine.render();
    }
  }
  // Capture les balles, compteurs, gagnant et objets propres à chaque mode.
  const { canvas, ctx, mode, ...state } = engine;
  return JSON.parse(JSON.stringify(state));
}

test.each(Object.entries(modules))("%s — replay à 30 et 60 images/s", (_, game) => {
  const engine = makeEngine("studio");
  const events = observe(engine);
  engine.setMode(game);
  const reference = simulate(engine, 4);
  const expected = events.splice(0);
  engine.reset();
  expect(simulate(engine, 2)).toEqual(reference);
  expect(events).toEqual(expected);

  const other = makeEngine("studio");
  const otherEvents = observe(other);
  other.setMode(game);
  expect(simulate(other, 4)).toEqual(reference);
  expect(otherEvents).toEqual(expected);
});

const physical = Object.values(modules).filter(game => !game.scriptedMotion);
test.each(physical)("$id — trois seeds distinctes", game => {
  const engine = makeEngine("A");
  engine.setMode(game);
  const starts = ["A", "B", "C"].map(seed => {
    engine.reset(seed);
    return JSON.stringify(engine.balls.map(b => [b.x, b.y, b.vx, b.vy]));
  });
  expect(new Set(starts).size).toBe(3);
});

test("deux moteurs entrelacés conservent leurs propres flux", () => {
  const a = makeEngine("0");
  const b = makeEngine("0");
  const game = physical.find(g => g.id === "plinko");
  a.setMode(game);
  b.setMode(game);
  for (let i = 0; i < 1200; i++) {
    a.update(1 / 120);
    b.visualRandom();
    b.update(1 / 120);
  }
  expect(a.balls).toEqual(b.balls);
  a.reset("nouvelle");
  const reference = makeEngine("0");
  reference.setMode(game);
  simulate(reference, 4);
  expect(b.random()).toBe(reference.random());
});

test.each(Object.values(modules))("$id — état et événements des quatre profils", game => {
  let reference;
  for (const { width, height, fps } of profiles) {
    const engine = makeEngine("multi-profile");
    Object.assign(engine.canvas, { width, height });
    engine.ctx.canvas = engine.canvas;
    const events = observe(engine);
    engine.setMode(game);
    const state = simulate(engine, 120 / fps);
    reference ??= { state, events };
    expect({ state, events }).toEqual(reference);
  }
});
