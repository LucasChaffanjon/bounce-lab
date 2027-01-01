import { expect, test } from "vitest";
import demo from "../../examples/swarm-rush.json";
import { Engine } from "../../src/core/engine.js";
import { outcome } from "../../src/core/outcome.js";
import { HZ, observe } from "../../src/core/telemetry.js";
import { normalizeConfig } from "../../src/core/config.js";
import * as mode from "../../src/games/swarm-rush.js";

function setup(physics = {}, trails = false) {
  const events = [];
  const e = new Engine({ getContext: () => null }, {
    ...demo.physics, collisions: false, ...physics, seed: demo.seed, trails,
  });
  e.onEvent = ev => { if (ev.type === "spawn") events.push(ev); };
  e.render = () => {};
  e.setMode(mode);
  return { e, events };
}

function putOnRim(e, b, angle = -Math.PI / 2) {
  const x = Math.cos(angle), y = Math.sin(angle), distance = 214 - b.r;
  Object.assign(b, { x: 270 + x * distance, y: 474 + y * distance, vx: x * 265, vy: y * 265 });
}

test("seuls les impacts sur l’arc lancent une naissance, même sans collisions", () => {
  const { e, events } = setup({ count: 32, swarmArcDegrees: 60 });
  const [parent] = e.balls;
  e.swarm.phase = -Math.PI / 2;
  putOnRim(e, parent, Math.PI / 2);
  e.update(1 / HZ);
  expect(events).toHaveLength(0);
  for (let i = 0; i < 4; i++) e.update(1 / HZ);
  const blocker = e.newBall(270, 474 - (214 - parent.r) + (2 * parent.r + 0.5), {
    r: parent.r, vx: 0, vy: 0,
  });
  putOnRim(e, parent);
  e.update(1 / HZ);
  const child = e.balls[2];
  expect(events).toMatchObject([{ parent: parent.id, ball: child.id, population: 3 }]);
  expect(child.trail).toHaveLength(0);
  for (const other of [parent, blocker]) {
    expect(Math.hypot(child.x - other.x, child.y - other.y)).toBeGreaterThan(other.r + child.r);
  }
  for (let i = 0; i < 4; i++) {
    putOnRim(e, parent);
    e.update(1 / HZ);
  }
  expect(events).toHaveLength(1);
  putOnRim(e, child);
  e.update(1 / HZ);
  expect(events.at(-1)).toMatchObject({ parent: child.id, population: 4 });
});

test("les impacts simultanés respectent le plafond et la célébration laisse les balles bouger", () => {
  const { e, events } = setup({ swarmTarget: 3, swarmArcDegrees: 60, speed: 3, ballSize: 28 }, true);
  const [first] = e.balls;
  const second = e.newBall(270, 474, { r: first.r, rimArmed: true });
  e.swarm.phase = -Math.PI / 2;
  putOnRim(e, first, -1.8);
  putOnRim(e, second, -1.3);
  expect(outcome(e, 0)).toBeNull();
  e.update(1 / HZ);
  expect(events).toMatchObject([{ parent: first.id, ball: 2, population: 3 }]);
  expect(e.balls[2].trail).toHaveLength(0);
  expect(outcome(e, 1)).toEqual({ kind: "objective", label: "TARGET REACHED!", tick: 1, population: 3, target: 3 });
  const position = e.balls[2].x;
  for (let i = 0; i < 3 * HZ; i++) e.update(1 / HZ);
  expect(e.balls[2].x).not.toBe(position);
  expect(e.balls).toHaveLength(3);
  expect(events).toHaveLength(1);
  e.balls[2].alive = false;
  expect(outcome(e, 361)).toBeNull();
  e.reset();
  expect(e.balls).toHaveLength(1);
  expect(e.swarm.finishedAt).toBeNull();
});

test("la démo valide 49 naissances espacées, l’objectif de 50 et la durée de production", () => {
  const { e } = setup(demo.physics, true);
  const events = [];
  const t = observe(e, 87, event => { if (event.type === "spawn") events.push(event); });
  expect(t).toMatchObject({ invalid: false, active: 50, spawned: 49, target: 50, changes: 49,
    end: { tick: 7998, population: 50, target: 50 } });
  expect(t.quietTicks).toBeLessThan(18 * HZ);
  expect(events.map(ev => ev.active)).toEqual(Array.from({ length: 49 }, (_, i) => i + 2));
  expect(events.some(ev => ev.parent > 0)).toBe(true);
  expect(demo.duration).toBe(Math.ceil(t.tick / HZ) + 3);
  e.reset();
  expect(observe(e, 87)).toEqual(t);
});

test("les valeurs par défaut et les limites sont cohérentes avec le JSON", () => {
  const c = structuredClone(demo);
  delete c.physics.swarmTarget;
  delete c.physics.swarmArcDegrees;
  expect(setup(normalizeConfig(c).physics).e.swarm.target).toBe(50);
  for (const [key, value] of [["swarmTarget", 1], ["swarmTarget", 65], ["swarmArcDegrees", 121], ["swarmArcDegrees", 8.5]]) {
    expect(() => normalizeConfig({ ...c, physics: { ...c.physics, [key]: value } })).toThrow(key);
  }
  expect(() => normalizeConfig({ ...demo, game: "plinko" })).toThrow(/réservés/);
});
