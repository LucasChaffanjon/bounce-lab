import { isDeepStrictEqual } from "node:util";
import { gamesEN, family } from "../../src/core/outcome.js";
import short from "../../examples/plinko-fullhd30.json" with { type: "json" };
import long from "../../examples/plinko-65s.json" with { type: "json" };
import { createRandom } from "../../src/core/random.js";
import { httpError, limits } from "../jobs.mjs";
import { swarmId } from "../../src/core/swarm-settings.js";

// A small vocabulary keeps all public copy grounded in known mechanics.
const scenes = {
  plinko: "the gaps between the pegs", magnet: "the curves around the center",
  triangles: "the last blocks", "glass-break": "the glass platforms",
  "wall-melody": "the beat along the walls", "rhythm-bounce": "the rhythm of the jumps",
  cascade: "the rotating gaps", spiral: "the spiral openings",
  "color-infection": "the color changes", "color-infection-v2": "the multicolor trails",
  escape: "the gap in the ring", grow: "the changing ball sizes",
  hellyeah: "the breakable barriers", obstacle: "the ramps",
  knockout: "the shrinking arena", laser: "the sweeping laser",
  "merge-arena": "the matching levels", "trail-duel": "the rival trails",
  [swarmId]: "the glowing rim",
};
const production = ["color-infection-v2", "color-infection", "triangles", "hellyeah"];
const rotating = ["cascade", "spiral", "laser", "escape"];
const invalid = () => httpError(422, "Plan créatif invalide");
function check(ok) { if (!ok) throw invalid(); }

export function readRequest(text) {
  let obj;
  try { obj = JSON.parse(text); } catch { throw httpError(400, "JSON illisible"); }
  if (obj?.mode === "production" && obj.search === true &&
      Object.keys(obj).every(k => ["mode", "search", "game"].includes(k)) &&
      (obj.game === undefined || typeof obj.game === "string" && Object.hasOwn(scenes, obj.game) &&
        family(obj.game) !== "open")) return obj;
  if (!obj || Object.keys(obj).length !== 1 || !["test", "production"].includes(obj.mode)) {
    throw httpError(400, "Mode non autorisé — fournir uniquement mode test ou production");
  }
  return obj;
}

function variant(data, mode, game, sequence, intense) {
  const base = mode === "test" ? short : long;
  const { id, scriptedMotion } = game;
  const seed = "lab-" + mode + "-" + sequence + "-" + id + (intense ? "-b" : "-a");
  const random = createRandom(seed, "creative");
  const pick = (min, max) => min + Math.floor(random() * (max - min + 1));
  const track = scriptedMotion ? data.tracks.toSorted((a, b) => a.voices - b.voices).at(intense ? -1 : 0) : null;
  const p = { ...base.physics, ballSize: pick(7, 10) };
  if (id === swarmId) {
    Object.assign(p, { count: 1, gravity: 0, speed: 1, ballSize: 20, elasticity: 1,
      collisions: intense, swarmTarget: 50, swarmArcDegrees: intense ? 24 : 28 });
  } else if (scriptedMotion) {
    p.count = track.voices;
    p.collisions = false;
  } else {
    p.count = intense ? pick(8, 12) : pick(3, 6);
    p.gravity = id === "magnet" || id === "triangles" ? pick(0, 7) * 10 : pick(12, 32) * 10;
    p.speed = pick(intense ? 12 : 8, intense ? 15 : 10) / 10;
    p.elasticity = pick(94, 100) / 100;
    p.collisions = id !== "merge-arena" && (intense || random() > 0.4);
    if (rotating.includes(id)) p.rotation = pick(5, intense ? 20 : 10) / 10;
    if (id === "grow") p.growth = intense ? 15 : 6;
    if (id === "merge-arena") p.mergeGrowthPercent = intense ? 32 : 18;
    if (id === "hellyeah") Object.assign(p, {
      obstacleBarrierCount: intense ? 6 : 3, obstacleBarrierHP: intense ? 7 : 3,
      obstacleHpIncrease: 1.2, obstacleRampCount: intense ? 8 : 5,
    });
  }
  const config = data.validate(JSON.stringify({ ...base, game: id, seed, physics: p,
    duration: mode === "test" ? 5 : 65, rhythmTrack: track?.id ?? null,
    export: data.profiles.find(p => p.profile === "fullhd30"),
  }));
  const balls = data.simulation(config).balls;
  check(balls.length === p.count && balls.length <= limits.balls);
  return { config, scene: scenes[id], colors: [...new Set(balls.map(ball => ball.color))],
    difficulty: intense ? "intense" : "light" };
}

export function menu(data, mode, { sequence, recent }, gameId) {
  const order = mode === "test" ? Object.keys(scenes) : gameId ? [gameId] : production;
  const games = order.map(id => data.games.find(g => g.id === id))
    .filter(g => g && (!g.scriptedMotion || data.tracks.length));
  check(games.length > 0);
  const avoid = recent.slice(0, Math.min(5, Math.floor(games.length / 2)));
  const options = [];
  for (let i = 0; i < games.length; i++) {
    const game = games[(sequence + i) % games.length];
    if (avoid.includes(game.id)) continue;
    for (const intense of [false, true]) options.push(variant(data, mode, game, sequence, intense));
  }
  return { mode, sequence, options };
}

const hooks = ["follow", "count", "compare"];
const titles = ["Echoes", "Sparks", "Fragments", "Reflections", "Pulses", "Mirages"];
const moods = ["in Orbit", "at Midnight", "in Motion", "in Neon", "in Flux", "of Light"];
const audio = ["sine", "triangle", "off"];

export function choices({ options }) {
  return {
    seed: options.map(o => o.config.seed),
    color: [...new Set(options.flatMap(o => o.colors))],
    hook: hooks, title: titles, mood: moods, sound: audio, trails: [true, false],
  };
}

export function mock(menu) {
  const random = createRandom(String(menu.sequence), "mock-" + menu.mode);
  const pick = list => list[Math.floor(random() * list.length)];
  const option = pick(menu.options.slice(0, 2));
  return { seed: option.config.seed, color: pick(option.colors), hook: pick(hooks),
    title: pick(titles), mood: pick(moods), sound: pick(audio.slice(0, 2)), trails: random() < 0.75 };
}

function highlight(engine, duration) {
  const counts = Array(duration).fill(0);
  let step = 0;
  engine.onEvent = e => {
    if (e.type === (engine.mode.scriptedMotion ? "music-note" : "bounce")) counts[Math.floor(step / 120)]++;
  };
  const eliminations = engine.mode.id === "knockout";
  let alive = engine.balls.length;
  for (; step < duration * 120; step++) {
    engine.update(1 / 120);
    if (eliminations) {
      const remaining = engine.balls.filter(b => b.alive).length;
      counts[Math.floor(step / 120)] += alive - remaining;
      alive = remaining;
    }
  }
  const peak = Math.max(...counts);
  const type = eliminations ? "eliminations" : engine.mode.scriptedMotion ? "notes" : "impacts";
  return { second: counts.indexOf(peak), events: peak, type };
}

// The provider only selects bounded, typed values. No provider text is executed
// or passed through to captions, file names, URLs or the render configuration.
export function buildPlan(data, menu, decision, conceptId) {
  const allowed = choices(menu);
  check(decision && Object.getPrototypeOf(decision) === Object.prototype &&
    Object.keys(decision).length === Object.keys(allowed).length &&
    Object.entries(allowed).every(([k, values]) => Object.hasOwn(decision, k) && values.includes(decision[k])));
  const { seed, color, hook, title, mood, sound, trails } = decision;
  const option = menu.options.find(o => o.config.seed === seed);
  check(option.colors.includes(color));
  const config = structuredClone(option.config);
  config.visual.trails = trails;
  config.audio = { audioMode: sound === "off" ? "off" : "bounce", volume: sound === "off" ? 0 : 0.18,
    instrument: sound === "off" ? "sine" : sound, notes: "", musicPreset: "custom", sample: null };
  const game = config.game;
  const peak = menu.mode === "test" ? highlight(data.simulation(config), config.duration) : null;
  const name = title + " " + mood + " · " + gamesEN[game];
  const visualHook = game === swarmId ? "Hit the light. Make a ball!" :
    family(game) === "infection" ? "Which color will take over?" : {
    follow: "Can you follow one ball?", count: "How many balls can you spot at the start?",
    compare: "What changes first?",
  }[hook];
  const objective = game === swarmId ? "Reach " + config.physics.swarmTarget + " balls." : "Watch " + scenes[game] + ".";
  return {
    schemaVersion: 1, conceptId, name, game, seed, mode: menu.mode, objective, visualHook,
    difficulty: option.difficulty, focusColor: color, expectedHighlight: peak,
    progression: "Follow " + scenes[game] + " from the opening move.",
    rationale: trails ? "Trails highlight each turn." : "Focus on the current positions.",
    config, tiktok: { title: name, description: visualHook + " " + objective,
      hashtags: ["#BounceLab", "#" + game.replaceAll("-", ""), config.rhythmTrack ? "#Rhythm" : "#Physics"] },
  };
}

export function validatePlan(data, menu, decision, plan) {
  try {
    check(typeof plan.conceptId === "string" && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(plan.conceptId));
    const text = JSON.stringify(plan.config);
    check(Buffer.byteLength(text) <= limits.bodyBytes);
    const c = data.validate(text);
    check(c.duration === (menu.mode === "test" ? 5 : 65) && c.export.profile === "fullhd30" &&
      c.export.width === 1080 && c.export.height === 1920 && c.export.fps === 30);
    // Exact equality also rejects legal Studio values that are irrelevant for this game.
    check(isDeepStrictEqual(plan, buildPlan(data, menu, decision, plan.conceptId)));
    return plan;
  } catch { throw invalid(); }
}
