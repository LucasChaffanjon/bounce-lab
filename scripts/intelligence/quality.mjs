import { isDeepStrictEqual } from "node:util";
import { observe, HZ } from "../../src/core/telemetry.js";

const clamp = x => Math.max(0, Math.min(1, x));
const mean = a => a.reduce((sum, n) => sum + n, 0) / Math.max(1, a.length);

export function reject(t, limits) {
  if (t.invalid) return "INCONSISTENT_RESULT";
  if (!t.end) return "NO_CONCLUSION";
  if (t.tick < limits.minSeconds * HZ) return "TOO_SHORT";
  if (t.tick > limits.maxSeconds * HZ) return "TOO_LONG";
  if (t.stillTicks > 6 * HZ || t.quietTicks > limits.maxIdle * HZ) return "INACTIVE";
  return null;
}

export function similarity(c, other) {
  if (c.game !== other.game) return 0;
  if (c.seed === other.seed) return 1;
  const a = c.physics, b = other.physics;
  const distance = Math.min(1, Math.abs(a.count - b.count) / 4) * 0.25 +
    Math.min(1, Math.abs(a.speed - b.speed) / 0.4) * 0.2 +
    Math.min(1, Math.abs(a.gravity - b.gravity) / 60) * 0.15 +
    Math.min(1, Math.abs(a.ballSize - b.ballSize) / 5) * 0.15 +
    Math.min(1, Math.abs(a.elasticity - b.elasticity) * 20) * 0.1 +
    Number(a.collisions !== b.collisions) * 0.1 + Number(c.visual.trails !== other.visual.trails) * 0.05;
  return 1 - distance;
}

export function score(t, nearest) {
  const { bins, kind } = t;
  const infection = kind === "infection";
  const activity = b => 0.6 * clamp(b.distance / 65) + 0.3 * clamp(b.changes) + 0.1 * clamp(b.impacts / 3);
  const parts = Array.from({ length: 5 }, (_, i) =>
    bins.slice(Math.floor(bins.length * i / 5), Math.floor(bins.length * (i + 1) / 5)));
  const coverage = mean(parts.map(part => Number(part.some(b => b.changes))));
  const density = mean(bins.map(b => clamp(b.changes)));
  const suspense = infection ? 0.6 * clamp(t.switches / 8) +
    0.4 * mean(bins.map(b => Number(b.colors >= 3))) :
    0.5 * coverage + 0.5 * mean(parts.slice(-2).map(p => Number(p.some(b => b.changes))));
  const raw = {
    opening: 15 * mean(bins.slice(0, 3).map(activity)),
    regularity: 20 * (0.8 * mean(bins.map(activity)) + 0.2 * clamp(t.cells / 30)),
    progress: 20 * (0.6 * coverage + 0.4 * clamp(density * (infection ? 2 : 5))),
    suspense: 20 * suspense,
    finale: 15 * (0.6 * mean(bins.slice(-6).map(activity)) + 0.4 * Number(bins.slice(-6).some(b => b.changes))),
    originality: 10 * (1 - nearest),
  };
  const points = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, Math.round(v * 10) / 10]));
  return { ...points, total: Math.round(Object.values(points).reduce((a, b) => a + b, 0) * 10) / 10 };
}

export function evaluate(data, config, limits, history) {
  const run = () => observe(data.simulation(config), limits.maxSeconds);
  const telemetry = run();
  let reason = reject(telemetry, limits);
  const nearest = history.reduce((max, h) => Math.max(max, similarity(config, h)), 0);
  if (!reason && nearest >= 0.92) reason = "DUPLICATE";
  if (!reason && !isDeepStrictEqual(run(), telemetry)) reason = "NON_REPRODUCIBLE";
  if (reason) {
    const { bins, ...summary } = telemetry;
    return { config, reason, telemetry: summary };
  }
  const duration = Math.ceil(telemetry.tick / HZ) + limits.celebration;
  return { config: { ...config, duration }, telemetry, score: score(telemetry, nearest) };
}
