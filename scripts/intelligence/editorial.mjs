import { randomUUID } from "node:crypto";
import base from "../../examples/plinko-65s.json" with { type: "json" };
import { family } from "../../src/core/outcome.js";
import { swarmId } from "../../src/core/swarm-settings.js";
import { httpError } from "../jobs.mjs";
import { budgets } from "./search.mjs";
import preferences from "../../examples/editorial-preferences.json" with { type:"json" };

export const presets = Object.freeze({ ...budgets, advanced: 2000, extreme: 5000, overnight: 20000 });
export const mix = Object.freeze({ classic: 40, suspense: 30, rare: 20, experimental: 10 });
export const revision = "009a-1";
export const dynamicRevision = "2.13.1-dynamic";
export const revisions = Object.freeze([revision, dynamicRevision]);
const effectWeights = preferences.dynamicPhysics.weights;
const invalid = () => { throw httpError(422, "Options de découverte invalides"); };
const integer = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const plain = o => !!o && Object.getPrototypeOf(o) === Object.prototype;

export function chooseProfile(weights, history, deferred) {
  const keys = Object.keys(mix);
  if (!plain(weights) || Object.keys(weights).length !== keys.length ||
      keys.some(k => !integer(weights[k], 0, 100)) || keys.reduce((n,k) => n + weights[k], 0) !== 100) invalid();
  const recent = history.filter(p => p.profile);
  const deficit = k => weights[k] * (recent.length + 1) / 100 - recent.filter(p => p.profile === k).length;
  const order = keys.filter(k => weights[k]).sort((a,b) => deficit(b) - deficit(a));
  const allowed = order.filter(k => recent[0]?.profile !== k || recent[1]?.profile !== k);
  return allowed.find(k => k !== deferred) ?? allowed[0] ?? order[0];
}

function families(data, game) {
  const list = [];
  if (game==="infection-fast") {
    for (const speed of [0.2,0.3,0.4]) add("fast-"+Math.round(speed*10),"color-infection",
      {count:4,speed,gravity:0},speed===0.2);
  }
  function add(id, game, physics, experimental = false) {
    const config = data.validate(JSON.stringify({ ...base, game, rhythmTrack: null,
      physics: { ...base.physics, elasticity: 1, ballSize: 9, ...physics } }), true);
    if (data.simulation(config).balls.length !== physics.count) invalid();
    list.push({ id, config, experimental, n: 0, valid: 0, points: 0 });
  }
  if (game === "infection-mobile") {
    for (const count of [3,4,5]) add("v2-" + count, "color-infection-v2",
      { count, gravity: 10, speed: 0.3, collisions: true });
  }
  if (game === "infection" || game === "color-infection") {
    for (const count of [4, 8]) add("v1-" + count, "color-infection", { count, speed: 0.2, gravity: 0 }, count === 4);
  }
  if (game === "infection" || game === "color-infection-v2") {
    for (const collisions of [true, false]) add(collisions ? "v2-on" : "v2-off", "color-infection-v2",
      { count: 8, gravity: 10, speed: 0.3, collisions }, !collisions);
  }
  if (game === swarmId) {
    for (const collisions of [true, false]) {
      add(collisions ? "swarm-on" : "swarm-off", game, {
        count: 1, gravity: 0, speed: 1, collisions, ballSize: 20,
        swarmArcDegrees: collisions ? 24 : 28, swarmTarget: 50,
      }, !collisions);
    }
  }
  if (!list.length) {
    if (!data.games.some(g => g.id === game) || family(game) === "open") invalid();
    for (const light of [true, false]) {
      const physics = { count: light ? 4 : 8, gravity: light ? 30 : 150, speed: light ? 0.5 : 1 };
      if (game === "merge-arena") physics.collisions = false;
      if (game === "triangles") Object.assign(physics, { count: light ? 8 : 12, gravity: 10, speed: light ? 1 : 1.4 });
      if (game === "hellyeah") Object.assign(physics, { gravity: 220, obstacleBarrierCount: light ? 4 : 6,
        obstacleBarrierHP: 4, obstacleRampCount: 8, obstacleHpIncrease: 1 });
      add(game + (light ? "-light" : "-dense"), game, physics, light);
    }
  }
  return list;
}

export function options(data, input, history = [], deferred) {
  const defaults = { preset: "standard", count: undefined, seed: randomUUID(), game: "auto",
    profile: "auto", effect: undefined, weights: mix, workers: 2, batchSize: 64, timeoutMs: 1800000 };
  if (!plain(input) || Object.keys(input).some(k => !Object.hasOwn(defaults, k))) invalid();
  const o = { ...defaults, ...input };
  const suggestion = chooseProfile(o.weights, history, deferred?.profile);
  if (typeof o.profile !== "string" || !["auto","dynamic"].includes(o.profile) && !Object.hasOwn(mix, o.profile) ||
      typeof o.preset !== "string" || !Object.hasOwn(presets, o.preset) ||
      typeof o.seed !== "string" || !/^[a-zA-Z0-9_-]{1,60}$/.test(o.seed) ||
      !integer(o.timeoutMs, 1, 43200000) || !integer(o.workers, 1, 2) || !integer(o.batchSize, 8, 128)) invalid();
  if (o.effect !== undefined && (o.profile !== "dynamic" || typeof o.effect !== "string" ||
      !Object.hasOwn(effectWeights, o.effect))) invalid();
  const recent = history.slice(0, 10).map(p => p.game);
  const games = ["infection", "triangles", "hellyeah", "laser", "merge-arena"];
  const used = g => recent.filter(id => id === g || g === "infection" && family(id) === "infection").length;
  const priority = g => preferences.priorities[g]*(recent.length+1)/100-used(g);
  const preferred = games.sort((a,b) => priority(b) - priority(a)).find(g => g !== deferred?.game);
  const decision = { requested: o.profile, suggestion, requestedGame: o.game, preferred, recent, deferred: deferred?.id };
  if (o.profile === "auto") o.profile = suggestion;
  if (o.game === "auto") {
    o.game = preferred === "infection" && o.profile === "suspense" ? "infection-mobile" : preferred;
  }
  if (o.profile==="dynamic" && decision.requestedGame==="auto") o.game="infection-mobile";
  let strata = families(data, o.game);
  if (o.profile==="dynamic") {
    if (!["infection-mobile","infection-fast"].includes(o.game)) invalid();
    const bases=strata.filter(s=>s.config.physics.speed>=0.3);
    const event=(type,start,duration,to,transition="step")=>({type,start:start*120,end:(start+duration)*120,to,transition});
    const [gravityMin, gravityMax] = preferences.dynamicPhysics.gravitySeconds;
    const patterns = [
      ["d0", event("gravity",14,6,80,"linear")],
      ["gravity-mid", event("gravity",26,Math.round((gravityMin+gravityMax)/2),180,"linear")],
      ["gravity-high", event("gravity",40,gravityMax,300)],
      ["speed", event("speed",22,7,0.5)],
      ["elasticity", event("elasticity",32,7,0.86)],
    ].filter(([, e]) => !o.effect || e.type === o.effect);
    strata=bases.flatMap(s=>patterns.map(([name, e])=>{
      const config=structuredClone(s.config);
      config.physics.schedule={version:1,events:[{...e,id:e.type,from:config.physics[e.type]}]};
      return {...s,id:s.id+"-"+name,effect:e.type,config:data.validate(JSON.stringify(config),true)};
    }));
  }
  if (o.count === undefined) o.count = presets[o.preset];
  if (!integer(o.count, strata.length, presets[o.preset])) invalid();
  const effectBudgets = o.profile === "dynamic" ? allocateEffects(o, strata) : undefined;
  return { ...o, decision, strata, minimum: Math.max(1, Math.floor(o.count / (2 * strata.length))),
    ...(effectBudgets && { effectBudgets }) };
}

function allocateEffects(o, strata) {
  const groups = Object.entries(Object.groupBy(strata, s => s.effect)).map(([effect, candidates]) => ({
    effect, budget: candidates.length,
    target: o.count * (o.effect ? 1 : effectWeights[effect] / 100),
  }));
  for (let allocated = strata.length; allocated < o.count; allocated++) {
    const group = groups.toSorted((a,b) => (b.target-b.budget) - (a.target-a.budget))[0];
    group.budget++;
  }
  return Object.fromEntries(groups.map(({effect, budget}) => [effect, budget]));
}

// First guarantee half the budget across all arms. Then use weighted fair allocation
// with bounded bonuses. A zero-yield family always retains a positive weight.
function affinity(s, profile) {
  if (profile === "suspense") return 4 / Math.max(4, s.config.physics.count);
  if (profile === "rare") return 1 - Math.min(1, s.valid * 10 / Math.max(1, s.n));
  if (profile === "experimental") return Number(s.experimental);
  return Number(!s.experimental);
}

export function nextBatch(o, remaining) {
  const weight = s => 1 + affinity(s, o.profile) + s.points / (1000 * Math.max(1, s.valid)) +
    Math.min(0.5, 5 * s.valid / Math.max(1, s.n)) + (o.decision.recent.includes(s.config.game) ? 0 : 0.5);
  let strata = o.strata, minimum = o.minimum;
  if (o.effectBudgets) {
    const groups = Object.entries(Object.groupBy(strata, s => s.effect)).map(([effect, candidates]) => ({
      candidates, budget: o.effectBudgets[effect], used: candidates.reduce((n, s) => n + s.n, 0),
    }));
    const group = groups.filter(g => g.used < g.budget).sort((a,b) => a.used/a.budget - b.used/b.budget)[0];
    strata = group.candidates;
    remaining = Math.min(remaining, group.budget - group.used);
    minimum = Math.max(1, Math.floor(group.budget / (2 * strata.length)));
  }
  const priority = s => s.n < minimum ? s.n - minimum : (s.n - minimum + 1) / weight(s);
  const s = strata.toSorted((a,b) => priority(a) - priority(b))[0];
  const chunk = s.n < minimum ? minimum - s.n : Math.ceil(minimum / 4);
  return { family: s.id, start: s.n, size: Math.min(o.batchSize, remaining, chunk) };
}

// One-sided conservative tail estimate using the upper end of a Wilson 95% interval.
// Exclude the evaluated seed. Ties and games still running at 87s count in the tail.
export function rarity(tail, reference) {
  if (reference < 100) return null;
  const p = tail / reference, z = 1.96, k = z * z / reference;
  const upper = (p + k/2 + z * Math.sqrt((p * (1-p) + k/4) / reference)) / (1 + k);
  return Math.round(1000 * (1 - upper)) / 10;
}

export function merit(s, profile, total, suspense, rare) {
  if (total < 60 || suspense < 25) return null;
  if (profile === "rare" && (rare === null || rare < 90 || suspense < 40)) return null;
  if (profile === "suspense" && suspense < 50) return null;
  const bonus = { classic: total, dynamic:suspense, suspense, rare, experimental: 100 * Number(s.experimental) };
  return Math.round(10 * (0.75 * total + 0.25 * bonus[profile])) / 10;
}
