import { Worker } from "node:worker_threads";
import { createRandom } from "../../src/core/random.js";
import { family } from "../../src/core/outcome.js";
import { swarmId } from "../../src/core/swarm-settings.js";
import { httpError } from "../jobs.mjs";

export const budgets = Object.freeze({ quick: 25, standard: 100, deep: 500 });
export const standardLimits = Object.freeze({ minSeconds: 65, maxSeconds: 87, celebration: 3,
  maxVideoSeconds: 90, maxIdle: 18 });

export function settings(input, seed) {
  const invalid = () => { throw httpError(422, "Paramètres de recherche invalides"); };
  const defaults = { preset: "standard", seed, ...standardLimits,
    timeoutMs: 120000, vary: true, count: undefined, parameters: undefined };
  if (!input || Object.getPrototypeOf(input) !== Object.prototype ||
      Object.keys(input).some(k => !Object.hasOwn(defaults, k))) invalid();
  const o = { ...defaults, ...input };
  if (!Object.hasOwn(budgets, o.preset) || typeof o.preset !== "string" ||
      typeof o.seed !== "string" || !/^[a-zA-Z0-9_-]{1,100}$/.test(o.seed) || typeof o.vary !== "boolean") invalid();
  if (o.count === undefined) o.count = budgets[o.preset];
  for (const [v, min, max] of [[o.count, 1, budgets[o.preset]], [o.celebration, 1, 5],
    [o.maxVideoSeconds, 6, 90], [o.minSeconds, 5, 89], [o.maxSeconds, o.minSeconds, o.maxVideoSeconds - o.celebration],
    [o.maxIdle, 3, 25], [o.timeoutMs, 1, 180000]]) {
    if (!Number.isInteger(v) || v < min || v > max) invalid();
  }
  return o;
}

export function validateParameters(game, parameters) {
  if (parameters === undefined) return;
  const keys = game === swarmId
    ? ["speed", "ballSize", "collisions", "swarmTarget", "swarmArcDegrees"]
    : ["count", "speed", "gravity", "elasticity"];
  if (family(game) === "infection") keys.push("ballSize", "collisions");
  if (["cascade", "spiral", "laser", "escape"].includes(game)) keys.push("rotation");
  if (game === "hellyeah") keys.push("obstacleBarrierCount", "obstacleBarrierHP", "obstacleRampCount", "obstacleHpIncrease");
  if (!Array.isArray(parameters) || parameters.length > keys.length ||
      parameters.some(k => !keys.includes(k))) throw httpError(422, "Paramètres non autorisés pour ce jeu");
}

export function candidate(base, options, index) {
  const c = structuredClone(base);
  c.seed = options.seed + "-" + index;
  if (!options.vary || index === 0) return c;
  const rand = createRandom(c.seed, "search-v1");
  const pick = a => a[Math.floor(rand() * a.length)];
  const p = c.physics;
  if (c.game === swarmId) {
    p.speed = pick([0.8, 0.9, 1, 1.1, 1.2]);
    p.ballSize = pick([16, 18, 20, 24]);
    p.collisions = pick([true, true, false]);
    p.swarmTarget = pick([40, 50, 50, 60]);
    p.swarmArcDegrees = pick([24, 28, 32, 36, 40]);
  } else if (family(c.game) === "infection") {
    const v2 = c.game === "color-infection-v2";
    p.count = v2 ? pick([6, 7, 8, 9]) : pick([5, 6, 7, 8, 9]);
    p.speed = v2 ? pick([0.2, 0.3, 0.3, 0.4]) : 0.2;
    p.gravity = v2 ? pick([0, 10, 20, 30]) : pick([0, 0, 0, 10]);
    p.ballSize = pick([6, 8, 10, 12]);
    p.collisions = v2 ? rand() > 0.2 : true;
    p.elasticity = 1;
  } else {
    p.count = c.game === "merge-arena" ? pick([4, 8, 16]) : pick([3, 4, 5, 7, 10]);
    p.speed = pick([0.3, 0.5, 0.8, 1, 1.3]);
    p.gravity = pick([0, 30, 80, 150, 260]);
    p.elasticity = pick([0.98, 1]);
    if (c.game === "triangles") {
      p.count = pick([8, 10, 12, 14]);
      p.gravity = pick([0, 10, 30]);
      p.speed = pick([1, 1.2, 1.4, 1.6]);
      p.elasticity = 1;
    }
    if (c.game === "hellyeah") {
      p.gravity = pick([160, 220, 280, 340]);
      p.obstacleBarrierCount = pick([4, 5, 6]);
      p.obstacleBarrierHP = pick([3, 4, 5]);
      p.obstacleRampCount = pick([6, 8, 9]);
      p.obstacleHpIncrease = 1;
    }
    if (["cascade", "spiral", "laser", "escape"].includes(c.game)) p.rotation = pick([0.3, 0.7, 1.2]);
  }
  if (options.parameters) c.physics = { ...base.physics,
    ...Object.fromEntries(options.parameters.map(k => [k, p[k]])) };
  return c;
}

export function rank(rows) {
  const reasons = {};
  const ranked = [];
  for (const row of rows) {
    if (row.reason) reasons[row.reason] = (reasons[row.reason] ?? 0) + 1;
    else ranked.push(row);
  }
  ranked.sort((a, b) => b.score.total - a.score.total || a.index - b.index);
  return { explored: rows.length, valid: ranked.length, reasons, best: ranked[0] ?? null };
}

export async function search(data, base, input, {
  history = [], signal, progress = () => {}, workerCount = 2, indices,
} = {}) {
  const options = settings(input, base.seed);
  if (![1, 2].includes(workerCount)) throw httpError(422, "Nombre de workers invalide");
  const game = data.validate(JSON.stringify(base), true).game;
  validateParameters(game, options.parameters);
  if (base.export.profile !== "fullhd30" || base.rhythmTrack !== null && family(game) !== "open") {
    throw httpError(422, "Profil ou ressource de recherche invalide");
  }
  if (family(game) === "open") return { ...rank([]), rows: [], unsupported: true };
  const workers = [];
  const rows = new Array(options.count);
  const deadline = AbortSignal.timeout(options.timeoutMs);
  const stop = signal ? AbortSignal.any([signal, deadline]) : deadline;
  let next = 0, completed = 0;
  let cancel;
  try {
    await new Promise((resolve, reject) => {
      cancel = () => reject(Error(deadline.aborted ? "SEARCH_TIMEOUT" : "SEARCH_CANCELLED"));
      if (stop.aborted) return cancel();
      stop.addEventListener("abort", cancel, { once: true });
      const dispatch = w => {
        if (next === options.count) return;
        const index = next++;
        const config = data.validate(JSON.stringify(candidate(base, options, indices?.[index] ?? index)), true);
        w.postMessage({ index, config });
      };
      for (let i = 0; i < Math.min(2, workerCount, options.count); i++) {
        const w = new Worker(new URL("./worker.mjs", import.meta.url), {
          workerData: { game, limits: options, history }, env: {}, execArgv: [],
          resourceLimits: { maxOldGenerationSizeMb: 128 },
        });
        workers.push(w);
        w.once("error", reject);
        w.once("exit", () => { if (completed !== options.count) reject(Error("WORKER_STOPPED")); });
        w.on("message", row => {
          try {
            rows[row.index] = row;
            progress(++completed, options.count, row);
            if (completed === options.count) resolve();
            else dispatch(w);
          } catch (e) { reject(e); }
        });
        dispatch(w);
      }
    });
    return { ...rank(rows), rows };
  } finally {
    stop.removeEventListener("abort", cancel);
    await Promise.all(workers.map(w => w.terminate()));
  }
}
